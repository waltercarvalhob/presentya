import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { Topo } from "./Admin";
import { linkNfc } from "./Promocao";
import { useLoja } from "../lib/store";
import { desenharPlaca } from "../lib/placa";
import { waLink } from "../lib/util";

// Gravação de placas NFC pelo navegador (Web NFC): só existe no Chrome para Android.
const SITE = location.protocol === "https:" ? location.origin : "https://presentya.netlify.app";
const UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ANDROID = /Android/.test(UA);
const SUPORTA = "NDEFReader" in window;

const DESTINOS = {
  ofertas: "Página de ofertas (abre o WhatsApp sozinha, igual ao cartaz)",
  notificacoes: "Ativar notificações de ofertas no celular",
  loja: "Loja virtual (página inicial)",
  clube: "Cadastro no Clube PresentYá",
  instagram: "Seguir no Instagram",
  whatsapp: "Conversar no WhatsApp",
  google: "Avaliar no Google",
  link: "Outro link",
};

/** Frase grande impressa na placa de QR Code, conforme o destino. */
const CHAMADAS = {
  ofertas: "Receba as ofertas no WhatsApp e no Instagram",
  notificacoes: "Ative e receba nossas ofertas no celular",
  loja: "Conheça nossa loja virtual",
  clube: "Entre para o Clube PresentYá",
  instagram: "Siga a PresentYá no Instagram",
  whatsapp: "Fale com a gente no WhatsApp",
  google: "Avalie a PresentYá no Google",
  link: "Aponte a câmera e confira",
};

/** meio: "nfc" (placa de encostar) ou "qr" (placa de apontar a câmera) — o destino é o mesmo; muda só a origem nos relatórios. */
function montarLink(f, config, meio = "nfc") {
  const origem = `utm_source=${meio}&utm_medium=placa&utm_campaign=` + encodeURIComponent(f.local.trim() || "loja");
  switch (f.destino) {
    case "ofertas": return linkNfc().replace(location.origin, SITE).replace("origem=nfc", "origem=" + meio);
    case "notificacoes": return `${SITE}/ofertas?origem=${meio}`;
    case "loja": return `${SITE}/?${origem}`;
    case "clube": return `${SITE}/cadastro?${origem}`;
    case "instagram": return `https://instagram.com/${(config.instagram || "presentya_").replace("@", "")}`;
    case "whatsapp": return waLink(config.whatsapp || "5598984084256", f.msg);
    default: return /^https?:\/\/\S+$/.test(f.link.trim()) ? f.link.trim() : "";
  }
}

function lerRegistros(e) {
  const textos = [...e.message.records].map((r) => {
    if (["url", "absolute-url", "text"].includes(r.recordType) && r.data) {
      return new TextDecoder(r.encoding || "utf-8").decode(r.data);
    }
    return `(registro do tipo ${r.recordType})`;
  });
  return textos.length ? "A placa contém: " + textos.join(" · ") : "A placa está vazia.";
}

function mensagemErro(err) {
  switch (err.name) {
    case "NotAllowedError": return "O Chrome não recebeu permissão para usar o NFC. Toque no cadeado ao lado do endereço do site e permita o NFC.";
    case "NotSupportedError": return "O NFC está desligado ou o celular não tem NFC. Ative em Configurações > Conexões > NFC.";
    case "NetworkError": return "A placa se afastou antes de terminar, ou está bloqueada. Tente de novo segurando a placa parada por 2 segundos.";
    default: return err.message || "Não foi possível usar a placa.";
  }
}

export function PlacasNfc() {
  const { config, toast } = useLoja();
  const [sp] = useSearchParams();
  const [f, setF] = useState({
    destino: DESTINOS[sp.get("destino")] ? sp.get("destino") : "ofertas",
    local: sp.get("local") ?? "balcao",
    msg: sp.get("msg") ?? "Oi! Vim pela placa da loja PresentYá",
    link: sp.get("link") ?? "",
  });
  const [bloquear, setBloquear] = useState(false);
  // Placa combinada: QR impresso + adesivo NFC colado atrás (encostar OU apontar a câmera).
  const [comNfc, setComNfc] = useState(true);
  const [estado, setEstado] = useState(null); // { tipo: "aguardando" | "ok" | "erro", texto }
  const [placa, setPlaca] = useState("");
  const [qrPagina, setQrPagina] = useState("");
  const operacao = useRef(null);

  const url = montarLink(f, config);
  const urlQr = montarLink(f, config, "qr");
  const instagram = (config.instagram || "presentya_").replace("@", "").trim();
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const paginaNoCelular = `${SITE}/admin/nfc?` + new URLSearchParams(f).toString();

  useEffect(() => {
    let atual = true;
    setPlaca("");
    if (urlQr) {
      desenharPlaca({ link: urlQr, chamada: CHAMADAS[f.destino], comNfc, instagram: f.destino === "instagram" ? "" : instagram })
        .then((png) => atual && setPlaca(png))
        .catch(() => atual && toast("Não consegui montar a placa com este link"));
    }
    return () => { atual = false; };
  }, [urlQr, f.destino, comNfc, instagram]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Imprime exatamente a mesma imagem do download, em 10 × 15 cm. */
  const imprimirPlaca = () => {
    const w = open("", "_blank");
    if (!w) { toast("Permita pop-ups deste site para imprimir"); return; }
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Placa QR Code PresentYá</title>
<style>@page{size:100mm 150mm;margin:0}*{margin:0}img{display:block;width:100mm;height:150mm}</style></head>
<body><img alt="Placa" onload="setTimeout(()=>print(),200)" src="${placa}"></body></html>`);
    w.document.close();
  };
  useEffect(() => {
    if (!SUPORTA && !IOS) QRCode.toDataURL(paginaNoCelular, { width: 280, margin: 2 }).then(setQrPagina);
  }, [paginaNoCelular]);
  useEffect(() => () => operacao.current?.abort(), []);

  const cancelar = () => { operacao.current?.abort(); operacao.current = null; setEstado(null); };

  const usarPlaca = async (gravar) => {
    if (gravar && !url) return;
    if (gravar && bloquear && !confirm("Bloquear é DEFINITIVO: a placa nunca mais poderá ser regravada. Continuar?")) return;
    operacao.current?.abort();
    const ctrl = new AbortController();
    operacao.current = ctrl;
    const atual = () => operacao.current === ctrl;
    const ndef = new window.NDEFReader();
    setEstado({ tipo: "aguardando", texto: "Encoste a placa na parte de trás do celular e segure parada…" });
    try {
      if (gravar) {
        await ndef.write({ records: [{ recordType: "url", data: url }] }, { signal: ctrl.signal, overwrite: true });
        if (bloquear) {
          if (atual()) setEstado({ tipo: "aguardando", texto: "Gravada! Mantenha a placa encostada para bloquear…" });
          await ndef.makeReadOnly({ signal: ctrl.signal });
        }
        if (atual()) setEstado({ tipo: "ok", texto: bloquear ? "Placa gravada e bloqueada." : "Placa gravada! Teste encostando outro celular nela." });
      } else {
        const evento = await new Promise((ok, falha) => {
          ndef.onreading = ok;
          ndef.onreadingerror = () => falha(new DOMException("Não consegui ler a placa. Tente de novo.", "NotReadableError"));
          ctrl.signal.addEventListener("abort", () => falha(new DOMException("", "AbortError")));
          ndef.scan({ signal: ctrl.signal }).catch(falha);
        });
        if (atual()) setEstado({ tipo: "ok", texto: lerRegistros(evento) });
      }
    } catch (err) {
      if (atual() && err.name !== "AbortError") setEstado({ tipo: "erro", texto: mensagemErro(err) });
    } finally {
      if (atual()) { ctrl.abort(); operacao.current = null; }
    }
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(url); toast("Link copiado"); }
    catch { toast("Não consegui copiar; selecione o link e copie manualmente"); }
  };

  const ocupado = estado?.tipo === "aguardando";
  return (
    <>
      <Topo titulo="Placas QR Code / NFC" />
      <div className="nfc">
        <form className="form" onSubmit={(e) => e.preventDefault()}>
          <h3>1. O que a placa vai abrir</h3>
          <div className="row">
            <label>Destino
              <select {...campo("destino")} disabled={ocupado}>
                {Object.entries(DESTINOS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
            {(f.destino === "loja" || f.destino === "clube") && (
              <label>Onde a placa vai ficar<input {...campo("local")} placeholder="balcao, vitrine, embalagem…" maxLength={40} disabled={ocupado} />
                <small>Serve para saber de qual placa veio cada visita.</small></label>
            )}
            {f.destino === "notificacoes" && (
              <small style={{ flexBasis: "100%" }}>Quem ativar recebe as ofertas como notificação, com os botões <b>💬 WhatsApp</b> e <b>📷 Instagram</b> para ir direto à conversa ou ao perfil da loja (no iPhone a notificação chega sem os botões: tocar nela abre as ofertas).</small>
            )}
            {f.destino === "whatsapp" && (
              <label>Mensagem que já vem escrita<input {...campo("msg")} maxLength={200} disabled={ocupado} /></label>
            )}
            {(f.destino === "google" || f.destino === "link") && (
              <label>Link (começando com https://)<input {...campo("link")} type="url" placeholder="https://…" disabled={ocupado} />
                {f.destino === "google" && <small>No Google: Perfil da Empresa &gt; Pedir avaliações &gt; copiar link.</small>}</label>
            )}
          </div>
          {url ? <div className="detail nfc-url"><span>{url}</span><button type="button" className="mini-btn" onClick={copiar}>Copiar</button></div>
            : <div className="alert">Cole um link válido, começando com https://</div>}
        </form>

        {urlQr && (
          <div className="form">
            <h3>2. Imprimir a placa</h3>
            <label className="nfc-check"><input type="checkbox" checked={comNfc} onChange={(e) => setComNfc(e.target.checked)} />
              <span><b>Placa combinada: QR Code + adesivo NFC atrás</b> (recomendado) — o cliente <b>encosta o celular no círculo</b> ou <b>aponta a câmera</b> para o código.</span></label>
            <p style={{ color: "var(--muted)" }}>
              {comNfc
                ? <>Papel impresso sozinho não é sentido ao encostar: quem faz isso é o <b>chip NFC</b>. A placa traz o círculo <b>“Encoste aqui”</b>: o adesivo NFC (NTAG213, R$ 1–3 cada) vai colado <b>atrás desse círculo</b> — veja o passo 4. Os dois abrem o mesmo destino.</>
                : <>Só QR Code: funciona em qualquer celular (Android e iPhone) apontando a câmera.</>}
            </p>
            <div className="nfc-placa">
              {placa ? <img className="nfc-qr" src={placa} alt={"Placa com QR Code que abre " + urlQr} width={240} height={360} />
                : <div className="nfc-qr" style={{ width: 240, height: 360 }} aria-busy="true" />}
              <div style={{ display: "grid", gap: ".6rem", alignContent: "start" }}>
                <b>{CHAMADAS[f.destino]}</b>
                <button type="button" className="btn btn-gold" disabled={!placa} onClick={imprimirPlaca}>🖨️ Imprimir placa (10 × 15 cm)</button>
                {placa && <a className="btn btn-line" href={placa} download={`placa-presentya-${f.destino}.png`}>⬇️ Baixar placa (imagem PNG)</a>}
                <small>Imprima em papel firme ou adesivo e cole no balcão, na vitrine ou na embalagem. Quanto maior, de mais longe a câmera lê.{comNfc && <> Imprima no tamanho real (100%, sem “ajustar à página”) para o círculo ficar do tamanho do adesivo.</>}</small>
              </div>
            </div>
          </div>
        )}

        <div className="form">
          <h3>3. {comNfc ? "Gravar o adesivo NFC da placa" : "Placa NFC (opcional)"}</h3>
          {comNfc && <p style={{ color: "var(--muted)" }}>Grave o adesivo <b>antes</b> de colar (é mais fácil) e depois cole-o atrás do círculo “Encoste aqui”, como no passo 4.</p>}
          {SUPORTA ? (
            <>
              <label className="nfc-check"><input type="checkbox" checked={bloquear} onChange={(e) => setBloquear(e.target.checked)} disabled={ocupado} />
                Bloquear a placa depois de gravar (definitivo — ninguém mais consegue trocar o link)</label>
              <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
                <button type="button" className="btn btn-gold" disabled={!url || ocupado} onClick={() => usarPlaca(true)}>Gravar na placa</button>
                <button type="button" className="btn btn-line" disabled={ocupado} onClick={() => usarPlaca(false)}>Ler placa</button>
                {ocupado && <button type="button" className="btn btn-line" onClick={cancelar}>Cancelar</button>}
              </div>
              {estado && <div className={"nfc-status " + estado.tipo} role="status">{estado.texto}</div>}
            </>
          ) : IOS ? (
            <div className="alert">
              O iPhone não deixa sites gravarem NFC. Toque em <b>Copiar</b> acima e grave com o app <b>NFC Tools</b>:
              Gravar &gt; Adicionar registro &gt; URL/URI &gt; colar &gt; Gravar. Ou abra esta página no Chrome de um celular Android.
            </div>
          ) : ANDROID ? (
            <div className="alert">Abra esta página no <b>Google Chrome</b> para gravar a placa (outros navegadores do Android não têm NFC).</div>
          ) : (
            <details>
              <summary>Só se você tiver uma placa NFC: gravar pelo celular</summary>
              <p style={{ marginTop: ".6rem" }}>O computador não tem NFC. Para <b>gravar uma placa NFC</b>, aponte a câmera de um <b>celular Android</b> para o código abaixo: a página abre no Chrome do celular já preenchida (entre com seu login do painel).
                <b> Este código não é para os clientes</b> — para eles, use a placa do passo 2.</p>
              {qrPagina && <img className="nfc-qr" src={qrPagina} alt="QR Code para abrir esta página no celular" width={160} height={160} style={{ opacity: .85 }} />}
              <small>iPhone: copie o link e grave com o app NFC Tools.</small>
            </details>
          )}
        </div>
        {comNfc && (
          <div className="form">
            <h3>4. Como colocar o adesivo NFC na placa</h3>
            <ol className="nfc-passos">
              <li><b>Grave e teste o adesivo antes de colar</b> (passo 3): encoste um celular nele e veja a página abrir.</li>
              <li>Vire a placa impressa e coloque-a <b>contra a luz</b> (janela ou lanterna do celular): o círculo “Encoste aqui” aparece pelo verso. Marque o contorno a lápis.</li>
              <li>Cole o adesivo <b>no verso, centralizado nesse contorno</b>, com a face lisa virada para o papel. Alise com o dedo, sem dobrar: dobrar ou amassar quebra a antena.</li>
              <li>Fixe a placa com o <b>verso encostado numa superfície que não seja metal</b> (vidro, madeira, MDF, acrílico, papelão). Metal embaixo do adesivo bloqueia o NFC — se a base for metálica, ponha antes um calço de EVA ou papelão de 5 mm ou mais.</li>
              <li>Na vitrine, cole a placa <b>do lado de dentro do vidro</b> com a frente virada para a rua: o NFC atravessa vidro de até ~1 cm.</li>
              <li>Deixe o círculo <b>a uma altura fácil de alcançar</b> (de 1,0 m a 1,4 m do chão) e longe de outros adesivos NFC (pelo menos 10 cm).</li>
              <li>Para durar mais, <b>plastifique</b> ou use um porta-placa de acrílico: o NFC funciona através de 2–3 mm de plástico.</li>
              <li>Teste final com um <b>Android</b> (encoste o meio das costas no círculo) e um <b>iPhone</b> (encoste a parte de cima), com a tela desbloqueada.</li>
            </ol>
          </div>
        )}
      </div>
    </>
  );
}
