package br.com.presentya.mensageiro;

import br.com.presentya.domain.ContatoMensageiro;
import br.com.presentya.domain.ContatoMensageiro.Canal;
import br.com.presentya.domain.Oferta;
import br.com.presentya.repository.ContatoMensageiroRepository;
import br.com.presentya.repository.OfertaRepository;
import br.com.presentya.service.PromocaoService;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

/**
 * Robô de ofertas no WhatsApp: quem lê o QR Code e manda a mensagem já recebe as ofertas
 * do dia, e toda oferta nova vai sozinha para todos os contatos.
 */
@Service
public class MensageiroService {
    private static final Logger log = LoggerFactory.getLogger(MensageiroService.class);
    private static final Set<String> SAIR = Set.of("parar", "sair", "cancelar", "/parar", "/stop", "stop", "descadastrar");
    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM");
    /** Margem antes das 24 h da Meta, para não ter mensagem recusada no limite. */
    private static final Duration JANELA_WHATSAPP = Duration.ofHours(23);

    /** Oferta pronta para envio (sem entidade JPA, para ir para outra thread). */
    record Peca(String titulo, String descricao, String cupom, String validade, String foto, String video) {}

    private final ContatoMensageiroRepository contatos;
    private final OfertaRepository ofertas;
    private final WhatsappService whatsapp;
    private final String apiUrl;
    private final String paginaOfertas;
    private final ExecutorService fila = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "envio-mensageiro");
        t.setDaemon(true);
        return t;
    });
    private volatile String ultimoEnvio;

    public MensageiroService(ContatoMensageiroRepository contatos, OfertaRepository ofertas,
                             WhatsappService whatsapp, @Value("${app.api-url}") String apiUrl,
                             @Value("${app.frontend-url}") String frontendUrl) {
        this.contatos = contatos;
        this.ofertas = ofertas;
        this.whatsapp = whatsapp;
        this.apiUrl = apiUrl.replaceAll("/+$", "");
        this.paginaOfertas = frontendUrl.split(",")[0].trim().replaceAll("/+$", "") + "/ofertas";
    }

    /** O Telegram foi desligado: os contatos que vieram de lá saem da lista (não recebem mais nada). */
    @EventListener(ApplicationReadyEvent.class)
    public void removerContatosDoTelegram() {
        long removidos = contatos.deleteByCanal(Canal.TELEGRAM);
        if (removidos > 0) log.info("{} contato(s) do Telegram removido(s): o canal foi desligado.", removidos);
    }

    /** Mensagem que chegou pelo webhook do WhatsApp. */
    public void recebido(Canal canal, String destino, String nome, String texto, String origem) {
        String t = texto == null ? "" : texto.strip().toLowerCase();
        if (SAIR.contains(t)) {
            contatos.deleteByCanalAndDestino(canal, destino);
            fila.submit(() -> registrar(whatsapp.enviarTexto(destino, "Pronto, você não vai mais receber ofertas da PresentYá. "
                    + "Para voltar, é só mandar qualquer mensagem aqui. 💛")));
            return;
        }
        ContatoMensageiro c = contatos.findByCanalAndDestino(canal, destino).orElseGet(() -> new ContatoMensageiro(canal, destino));
        boolean novo = c.getId() == null;
        if (nome != null && !nome.isBlank()) c.setNome(nome.length() > 120 ? nome.substring(0, 120) : nome);
        if (c.getOrigem() == null) c.setOrigem(origem);
        c.setUltimaMensagemEm(Instant.now());
        contatos.save(c);
        List<Peca> vigentes = vigentes();
        String primeiroNome = c.getNome() == null ? "" : ", " + c.getNome().split(" ")[0];
        fila.submit(() -> boasVindas(canal, destino, primeiroNome, novo, vigentes));
    }

    /** Oferta que acabou de passar a valer: vai para todos os contatos do WhatsApp. */
    public void divulgar(Oferta o) {
        divulgar(peca(o), "🎁 Nova oferta na PresentYá!");
    }

    /** Anúncio que não é uma oferta cadastrada (produto em promoção, resumo do dia). */
    public void divulgar(String titulo, String descricao, Long fotoId, String cabecalho) {
        divulgar(new Peca(titulo, descricao, null, null, fotoId == null ? null : apiUrl + "/api/imagens/" + fotoId, null), cabecalho);
    }

    private void divulgar(Peca p, String cabecalho) {
        if (!whatsapp.ativo()) return;
        List<ContatoMensageiro> todos = contatos.findAllByCanal(Canal.WHATSAPP);
        Instant limite = Instant.now().minus(JANELA_WHATSAPP);
        for (ContatoMensageiro c : todos) {
            String destino = c.getDestino();
            boolean naJanela = c.getUltimaMensagemEm() != null && c.getUltimaMensagemEm().isAfter(limite);
            fila.submit(() -> {
                String erro;
                if (!naJanela) {
                    if (!whatsapp.temModelo()) return; // sem modelo aprovado a Meta recusaria
                    erro = whatsapp.enviarModelo(destino, p.titulo());
                } else {
                    erro = enviarPeca(destino, p, cabecalho);
                }
                registrar(erro);
            });
        }
    }

    /** Link que abre a conversa com a loja (público: vira o botão da vitrine e da página de ofertas). */
    public Map<String, String> links(String whatsappPadrao) {
        // Sem emoji: o redirecionamento do wa.me estraga caracteres de 4 bytes e a mensagem chegaria com "�".
        String texto = "Quero receber as ofertas da PresentYá (vitrine)";
        return Map.of("whatsapp", "https://wa.me/" + whatsapp.numero(whatsappPadrao) + "?text="
                + java.net.URLEncoder.encode(texto, java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20"));
    }

    public Map<String, Object> resumo(String whatsappPadrao) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("whatsapp", Map.of("ativo", whatsapp.ativo(), "modelo", whatsapp.temModelo(),
                "contatos", contatos.countByCanal(Canal.WHATSAPP), "link", links(whatsappPadrao).get("whatsapp")));
        r.put("ultimoEnvio", ultimoEnvio == null ? "" : ultimoEnvio);
        return r;
    }

    private void boasVindas(Canal canal, String destino, String primeiroNome, boolean novo, List<Peca> vigentes) {
        String oi = (novo ? "Oi" + primeiroNome + "! 👋 Que bom ter você aqui. " : "Oi de novo" + primeiroNome + "! ")
                + (vigentes.isEmpty()
                    ? "Agora você recebe as ofertas da PresentYá aqui, assim que saírem. Hoje ainda não tem oferta, mas fica de olho!"
                    : "Estas são as ofertas de hoje da PresentYá 🎁. As próximas chegam aqui sozinhas.");
        registrar(whatsapp.enviarTexto(destino, oi + "\n\nPara não receber mais, mande PARAR."));
        for (Peca p : vigentes.stream().limit(5).toList()) {
            String erro = enviarPeca(destino, p, null);
            registrar(erro);
            if (erro != null) break;
        }
    }

    private String enviarPeca(String destino, Peca p, String cabecalho) {
        String legenda = legenda(p, cabecalho);
        String comLink = legenda + "\n\nVeja todas: " + paginaOfertas;
        String erro = p.video() != null ? whatsapp.enviarVideo(destino, p.video(), comLink)
                : p.foto() != null ? whatsapp.enviarFoto(destino, p.foto(), comLink) : null;
        if (erro == null && (p.video() != null || p.foto() != null)) return null;
        return whatsapp.enviarTexto(destino, comLink);
    }

    private static String legenda(Peca p, String cabecalho) {
        String titulo = "*" + p.titulo() + "*";
        StringBuilder s = new StringBuilder();
        if (cabecalho != null) s.append(cabecalho).append("\n\n");
        s.append("🎁 ").append(titulo);
        if (p.descricao() != null) s.append("\n").append(p.descricao());
        if (p.cupom() != null) s.append("\n🏷️ Cupom: ").append("*" + p.cupom() + "*");
        if (p.validade() != null) s.append("\n⏰ Válida até ").append(p.validade());
        return s.length() > 1000 ? s.substring(0, 999) + "…" : s.toString();
    }

    private List<Peca> vigentes() {
        return ofertas.findAllByOrderByOrdemAscCriadoEmDesc().stream().filter(PromocaoService::vigente).map(this::peca).toList();
    }

    private Peca peca(Oferta o) {
        return new Peca(o.getTitulo(), o.getDescricao(), o.getCupom(),
                o.getValidaAte() == null ? null : o.getValidaAte().format(DIA),
                o.getImagemId() == null ? null : apiUrl + "/api/imagens/" + o.getImagemId(),
                o.getVideoId() == null ? null : apiUrl + "/api/imagens/" + o.getVideoId());
    }

    private void registrar(String erro) {
        ultimoEnvio = Instant.now() + " " + (erro == null ? "OK" : erro);
        if (erro != null) log.warn("Envio de oferta falhou: {}", erro);
    }
}
