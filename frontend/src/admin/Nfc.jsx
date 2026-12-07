import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { Topo } from "./Admin";
import { linkNfc } from "./Promocao";
import { useLoja } from "../lib/store";
import { waLink } from "../lib/util";

// Gravação de placas NFC pelo navegador (Web NFC): só existe no Chrome para Android.
const SITE = location.protocol === "https:" ? location.origin : "https://presentya.netlify.app";
const UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ANDROID = /Android/.test(UA);
const SUPORTA = "NDEFReader" in window;

const DESTINOS = {
  ofertas: "Página de ofertas (abre o WhatsApp sozinha, igual ao cartaz)",
  loja: "Loja virtual (página inicial)",
  clube: "Cadastro no Clube PresentYá",
  instagram: "Seguir no Instagram",
  whatsapp: "Conversar no WhatsApp",
  google: "Avaliar no Google",
  link: "Outro link",
};

/** Frase grande impressa na placa de QR Code, conforme o destino. */
const CHAMADAS = {
  ofertas: "Receba as ofertas da loja no WhatsApp",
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
  const [qrLink, setQrLink] = useState("");
  const [qrPagina, setQrPagina] = useState("");
  const operacao = useRef(null);

  const url = montarLink(f, config);
  const urlQr = montarLink(f, config, "qr");
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const paginaNoCelular = `${SITE}/admin/nfc?` + new URLSearchParams(f).toString();

  // QR em alta resolução: nítido mesmo impresso grande.
  useEffect(() => {
    if (urlQr) QRCode.toDataURL(urlQr, { width: 1200, margin: 2, errorCorrectionLevel: "M" }).then(setQrLink);
    else setQrLink("");
  }, [urlQr]);

  /** Abre a placa pronta (tamanho de cartão 10 × 15 cm) e chama a impressão. */
  const imprimirPlaca = () => {
    const w = open("", "_blank");
    if (!w) { toast("Permita pop-ups deste site para imprimir"); return; }
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Placa QR Code PresentYá</title>
<style>
@page{size:100mm 150mm;margin:0}
*{box-sizing:border-box;margin:0}
body{font-family:Poppins,Arial,sans-serif;display:grid;place-items:center;min-height:100vh;background:#eee}
.placa{width:100mm;height:150mm;background:#F2C200;color:#111;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:9mm 8mm;text-align:center}
.marca{font-size:13mm;font-weight:800;letter-spacing:-.5mm;line-height:1}
.marca small{display:block;font-size:3mm;font-weight:600;letter-spacing:.6mm;margin-top:1.5mm}
h1{font-size:6.2mm;line-height:1.2;font-weight:800}
.qr{position:relative;background:#fff;border-radius:5mm;padding:3mm;width:70mm;height:70mm}
.qr img{width:100%;height:100%;display:block}
.selo{position:absolute;right:-5mm;top:-5mm;width:15mm;height:15mm;border-radius:50%;background:#111;color:#F2C200;display:grid;place-items:center;border:1mm solid #F2C200}
.selo svg{width:9mm;height:9mm}
p{font-size:3.6mm;font-weight:600;line-height:1.35}
@media print{body{background:none}}
</style></head><body><div class="placa">
<div class="marca">presentYá<small>ESTILO • CRIATIVIDADE</small></div>
<h1>${esc(CHAMADAS[f.destino])}</h1>
<div class="qr"><img src="${qrLink}" alt="QR Code">${comNfc ? `<span class="selo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 8.5a5 5 0 0 1 0 7M9.5 6a9 9 0 0 1 0 12M13 3.5a13 13 0 0 1 0 17"/></svg></span>` : ""}</div>
<p>${comNfc ? "Encoste o celular no código<br>ou aponte a câmera" : "Aponte a câmera do celular para o código"}</p>
</div><script>document.querySelector("img").onload=()=>setTimeout(()=>print(),200)<\/script></body></html>`);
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

        {qrLink && (
          <div className="form">
            <h3>2. Imprimir a placa</h3>
            <label className="nfc-check"><input type="checkbox" checked={comNfc} onChange={(e) => setComNfc(e.target.checked)} />
              <span><b>Placa combinada: QR Code + adesivo NFC atrás</b> (recomendado) — o cliente <b>encosta o celular</b> ou <b>aponta a câmera</b>.</span></label>
            <p style={{ color: "var(--muted)" }}>
              {comNfc
                ? <>Papel impresso sozinho não é sentido ao encostar: quem faz isso é o <b>chip NFC</b>. Cole um adesivo NFC (NTAG213, R$ 1–3 cada) <b>atrás do QR Code</b> e grave-o no passo 3. Os dois abrem o mesmo destino.</>
                : <>Só QR Code: funciona em qualquer celular (Android e iPhone) apontando a câmera.</>}
            </p>
            <div className="nfc-placa">
              <img className="nfc-qr" src={qrLink} alt={"QR Code que abre " + urlQr} width={240} height={240} />
              <div style={{ display: "grid", gap: ".6rem", alignContent: "start" }}>
                <b>{CHAMADAS[f.destino]}</b>
                <button type="button" className="btn btn-gold" onClick={imprimirPlaca}>🖨️ Imprimir placa (10 × 15 cm)</button>
                <a className="btn btn-line btn-sm" href={qrLink} download={`qr-presentya-${f.destino}.png`}>Baixar só o QR Code</a>
                <small>Imprima em papel firme ou adesivo e cole no balcão, na vitrine ou na embalagem. Quanto maior, de mais longe a câmera lê.</small>
              </div>
            </div>
          </div>
        )}

        <div className="form">
          <h3>3. {comNfc ? "Gravar o adesivo NFC da placa" : "Placa NFC (opcional)"}</h3>
          {comNfc && <p style={{ color: "var(--muted)" }}>Grave o adesivo e depois cole-o atrás do QR Code impresso. Teste encostando um celular no código.</p>}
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
      </div>
    </>
  );
}
