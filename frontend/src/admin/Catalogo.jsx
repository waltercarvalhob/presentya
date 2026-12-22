import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Topo } from "./Admin";
import LeitorCodigo from "../components/LeitorCodigo";
import { Art, ILUSTRACOES } from "../lib/art";
import { api, imagemUrl } from "../lib/api";
import { useLoja } from "../lib/store";
import { brl, OCC, PARA, produtoUI } from "../lib/util";

const CORES = {
  "var(--rose-soft)": "Amarelo claro", "var(--gold-soft)": "Creme", "var(--sky)": "Marfim", "var(--paper)": "Papel",
  "var(--sage-soft)": "Areia", "var(--rose)": "Amarelo", "var(--gold-bright)": "Amarelo PresentYá", "var(--brand)": "Amarelo marca",
  "var(--gold)": "Dourado escuro", "var(--sage)": "Grafite", "var(--ink)": "Preto", "var(--card)": "Branco",
};

const VAZIO = {
  nome: "", descricao: "", preco: "", precoPromocional: "", estoque: "", personalizavel: false, novidade: true, maisVendido: false, ativo: true,
  imagemId: null, imagemUrl: null, ilustracao: "box", corFundo: "var(--rose-soft)", corA: "var(--rose)", corB: "var(--gold-bright)",
  categoriaId: "", ocasioes: [], publicos: [], codigoBarras: "", fotosExtras: [],
};

const MAX_FOTOS = 10;

/** Foto do celular costuma ter 4–8 MB: reduz para 1600 px em JPEG antes de enviar (sobe mais rápido e ocupa menos o banco). */
async function reduzirFoto(arquivo) {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type) || arquivo.size < 400_000) return arquivo;
  try {
    const bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return blob && blob.size < arquivo.size ? new File([blob], arquivo.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : arquivo;
  } catch { return arquivo; }
}

const paraEdicao = (d) => ({ ...VAZIO, ...d, precoPromocional: d.precoPromocional ?? "", estoque: d.estoque ?? "", categoriaId: d.categoriaId || "", codigoBarras: d.codigoBarras || "", fotosExtras: d.fotosExtras || [] });

/** Procura o código no catálogo e nas bases públicas (nome, descrição e foto). */
const consultarCodigo = (codigo) => api("/api/admin/produtos/codigo?valor=" + encodeURIComponent(codigo));

/** Preenche só o que ainda está vazio, para não apagar o que a pessoa já digitou. */
function comDadosDoCodigo(d, r) {
  return {
    ...d, codigoBarras: r.codigo,
    nome: d.nome || r.nome || "",
    descricao: d.descricao || r.descricao || "",
    ...(!d.imagemId && r.imagemId ? { imagemId: r.imagemId, imagemUrl: r.imagemUrl } : {}),
  };
}

const avisoCodigo = (r) => (r.fonte
  ? `Produto encontrado (${r.fonte}): confira nome, foto e preço`
  : "Código guardado. Não achamos este produto nas bases públicas: preencha o nome e tire a foto.");

function OpcoesCategoria({ categorias }) {
  return categorias.map((c) => c.filhas.length ? (
    <optgroup key={c.id} label={c.nome}>
      <option value={c.id}>{c.nome} (geral)</option>
      {c.filhas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
    </optgroup>
  ) : <option key={c.id} value={c.id}>{c.nome}</option>);
}

function FormProduto({ inicial, categorias, fechar, salvo, abrir }) {
  const { toast } = useLoja();
  const [d, setD] = useState(inicial);
  const [lendo, setLendo] = useState(false);
  const [buscando, setBuscando] = useState(false);

  const lerCodigo = async (codigo) => {
    setLendo(false);
    if (!codigo) return;
    setBuscando(true);
    try {
      const r = await consultarCodigo(codigo);
      if (r.existente && r.existente.id !== d.id) {
        if (confirm(`Já existe “${r.existente.nome}” com este código. Abrir esse produto para editar?`)) return abrir(r.existente);
        setD((x) => ({ ...x, codigoBarras: codigo }));
        return;
      }
      setD((x) => comDadosDoCodigo(x, r));
      toast(r.existente ? "Código confere com este produto" : avisoCodigo(r));
    } catch (err) { toast(err.message); setD((x) => ({ ...x, codigoBarras: codigo })); }
    finally { setBuscando(false); }
  };
  const [erro, setErro] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const set = (k) => (e) => setD({ ...d, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const marca = (k, v) => setD({ ...d, [k]: d[k].includes(v) ? d[k].filter((x) => x !== v) : [...d[k], v] });

  // Lista única de fotos: a primeira é a principal (vitrine), as outras formam a galeria.
  const fotos = d.imagemId ? [{ id: d.imagemId, url: d.imagemUrl }, ...d.fotosExtras] : [];
  const comFotos = (x, lista) => ({ ...x, imagemId: lista[0]?.id ?? null, imagemUrl: lista[0]?.url ?? null, fotosExtras: lista.slice(1) });
  const mudarFotos = (fn) => setD((x) => comFotos(x, fn(x.imagemId ? [{ id: x.imagemId, url: x.imagemUrl }, ...x.fotosExtras] : [])));
  const [subindo, setSubindo] = useState(0);

  const enviarFotos = async (e) => {
    const escolhidas = [...e.target.files];
    e.target.value = "";
    const vagas = MAX_FOTOS - fotos.length;
    if (!escolhidas.length) return;
    if (escolhidas.length > vagas) toast(`Máximo de ${MAX_FOTOS} fotos por produto: ${vagas > 0 ? `enviando só ${vagas}` : "remova alguma antes"}`);
    for (const f of escolhidas.slice(0, Math.max(0, vagas))) {
      setSubindo((n) => n + 1);
      try {
        const form = new FormData();
        form.append("arquivo", await reduzirFoto(f));
        const r = await api("/api/admin/imagens", { method: "POST", form });
        mudarFotos((l) => (l.length < MAX_FOTOS ? [...l, { id: r.id, url: r.url }] : l));
      } catch (err) { toast(err.message); }
      finally { setSubindo((n) => n - 1); }
    }
  };
  const tirar = (k) => mudarFotos((l) => l.filter((_, i) => i !== k));
  const principal = (k) => mudarFotos((l) => [l[k], ...l.filter((_, i) => i !== k)]);
  const mover = (k, dir) => mudarFotos((l) => {
    const j = k + dir;
    if (j < 0 || j >= l.length) return l;
    const n = [...l]; [n[k], n[j]] = [n[j], n[k]]; return n;
  });

  const salvar = async (e) => {
    e.preventDefault();
    setErro(null); setEnviando(true);
    const num = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));
    if (subindo) { setErro("Espere as fotos terminarem de enviar."); setEnviando(false); return; }
    const body = { ...d, fotosExtrasIds: d.fotosExtras.map((f) => f.id), preco: num(d.preco), precoPromocional: num(d.precoPromocional), estoque: d.estoque === "" ? null : parseInt(d.estoque, 10), categoriaId: d.categoriaId ? Number(d.categoriaId) : null };
    try {
      const r = await api(d.id ? `/api/admin/produtos/${d.id}` : "/api/admin/produtos", { method: d.id ? "PUT" : "POST", body });
      salvo(r);
    } catch (err) { setErro(err.message); setEnviando(false); }
  };

  const prev = produtoUI({ ...d, precoAtual: 0, criadoEm: new Date().toISOString() });
  return (
    <div className="drawer" onClick={(e) => e.target === e.currentTarget && fechar()}>
      <form className="panel wide form" style={{ borderRadius: 0 }} onSubmit={salvar} role="dialog" aria-modal="true" aria-label="Produto">
        <div className="panel-head"><h3>{d.id ? "Editar produto" : "Novo produto"}</h3><button type="button" className="close" onClick={fechar} aria-label="Fechar">×</button></div>
        {erro && <div className="alert" role="alert">{erro}</div>}
        <label>Código de barras / QR Code
          <div style={{ display: "flex", gap: ".5rem" }}>
            <input maxLength={200} value={d.codigoBarras || ""} onChange={set("codigoBarras")} placeholder="Leia com a câmera, um leitor USB ou digite"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); lerCodigo(e.currentTarget.value.trim()); } }} />
            <button type="button" className="btn btn-dark btn-sm" onClick={() => setLendo(true)} disabled={buscando}>{buscando ? "Buscando…" : "📷 Ler código"}</button>
          </div>
          <small>Ao ler, buscamos nome, descrição e foto do produto automaticamente.</small>
        </label>
        {lendo && <LeitorCodigo aoLer={lerCodigo} fechar={() => setLendo(false)} />}
        <label>Nome<input required maxLength={140} value={d.nome} onChange={set("nome")} /></label>
        <label>Descrição<textarea maxLength={4000} value={d.descricao || ""} onChange={set("descricao")} /></label>
        <label>Categoria<select value={d.categoriaId || ""} onChange={set("categoriaId")}><option value="">Sem categoria</option><OpcoesCategoria categorias={categorias} /></select></label>
        <div className="row">
          <label>Preço (R$)<input required inputMode="decimal" value={d.preco} onChange={set("preco")} placeholder="49,90" /></label>
          <label>Preço promocional (R$)<input inputMode="decimal" value={d.precoPromocional ?? ""} onChange={set("precoPromocional")} placeholder="vazio = sem oferta" />
            <small>Ao entrar em promoção, o produto é anunciado sozinho para todos (notificação e WhatsApp), dentro do horário de envio.</small></label>
        </div>
        <label>Estoque<input inputMode="numeric" value={d.estoque ?? ""} onChange={set("estoque")} placeholder="vazio = sob encomenda (sem controle)" /></label>
        <div className="check-grid">
          <label><input type="checkbox" checked={d.ativo} onChange={set("ativo")} /> Visível na loja</label>
          <label><input type="checkbox" checked={d.personalizavel} onChange={set("personalizavel")} /> Personalizável</label>
          <label><input type="checkbox" checked={d.novidade} onChange={set("novidade")} /> Lançamento</label>
          <label><input type="checkbox" checked={d.maisVendido} onChange={set("maisVendido")} /> Selo “Mais vendido”</label>
        </div>
        <label>Ocasiões</label>
        <div className="check-grid">{Object.entries(OCC).map(([v, t]) => <label key={v}><input type="checkbox" checked={d.ocasioes.includes(v)} onChange={() => marca("ocasioes", v)} /> {t}</label>)}</div>
        <label>Para quem</label>
        <div className="check-grid">{Object.entries(PARA).map(([v, t]) => <label key={v}><input type="checkbox" checked={d.publicos.includes(v)} onChange={() => marca("publicos", v)} /> {t}</label>)}</div>

        <label>Fotos do produto ({fotos.length} de {MAX_FOTOS})</label>
        <div style={{ display: "grid", gap: ".6rem" }}>
          {fotos.length ? (
            <div className="fotos-adm">
              {fotos.map((f, k) => (
                <div key={f.id} className={"foto-adm" + (k === 0 ? " principal" : "")}>
                  <img src={imagemUrl(f.url)} alt={`Foto ${k + 1}`} />
                  <div className="acoes">
                    {k > 0 && <button type="button" onClick={() => mover(k, -1)} aria-label="Mover para a esquerda" title="Mover para a esquerda">←</button>}
                    {k < fotos.length - 1 && <button type="button" onClick={() => mover(k, 1)} aria-label="Mover para a direita" title="Mover para a direita">→</button>}
                    <button type="button" onClick={() => tirar(k)} aria-label="Remover foto" title="Remover foto">×</button>
                  </div>
                  {k === 0 ? <span className="rot">Principal</span>
                    : <button type="button" className="rot" style={{ border: 0, cursor: "pointer", background: "rgba(255,255,255,.9)" }} onClick={() => principal(k)}>Tornar principal</button>}
                </div>
              ))}
            </div>
          ) : <div className="preview-art" style={{ background: d.corFundo }}><Art p={prev} /></div>}
          <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", alignItems: "center" }}>
            <label className="btn btn-dark btn-sm">📷 Tirar foto<input hidden type="file" accept="image/*" capture="environment" onChange={enviarFotos} disabled={fotos.length >= MAX_FOTOS} /></label>
            <label className="btn btn-line btn-sm">Escolher fotos<input hidden type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={enviarFotos} disabled={fotos.length >= MAX_FOTOS} /></label>
            {subindo > 0 && <small className="hand">Enviando {subindo} foto{subindo > 1 ? "s" : ""}…</small>}
          </div>
          <small>Pode escolher várias de uma vez (frente, costas, lado, detalhe, por dentro). A <b>principal</b> aparece na vitrine; no site o cliente passa as outras com as setas ou deslizando o dedo e toca para ampliar. Fotos grandes são reduzidas sozinhas. Sem foto, a loja mostra a ilustração.</small>
        </div>
        <div className="row">
          <label>Ilustração<select value={d.ilustracao} onChange={set("ilustracao")}>{Object.entries(ILUSTRACOES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label>Cor de fundo<select value={d.corFundo} onChange={set("corFundo")}>{Object.entries(CORES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label>Cor principal<select value={d.corA} onChange={set("corA")}>{Object.entries(CORES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label>Cor de detalhe<select value={d.corB} onChange={set("corB")}>{Object.entries(CORES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        </div>
        <div style={{ display: "flex", gap: ".6rem", marginTop: "auto" }}>
          <button className="btn btn-gold" disabled={enviando}>{enviando ? "Salvando…" : "Salvar produto"}</button>
          <button type="button" className="btn btn-line" onClick={fechar}>Cancelar</button>
        </div>
      </form>
    </div>
  );
}

export function Produtos() {
  const { recarregar, toast } = useLoja();
  const [lista, setLista] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [editando, setEditando] = useState(null);
  const [lendo, setLendo] = useState(false);
  const [busca, setBusca] = useState("");
  const [q, setQ] = useSearchParams();

  const carregar = () => api("/api/admin/produtos").then(setLista);
  useEffect(() => {
    carregar();
    api("/api/admin/categorias").catch(() => api("/api/categorias")).then(setCategorias);
  }, []);
  useEffect(() => { if (q.get("novo")) { setEditando(VAZIO); setQ({}); } }, [q, setQ]);

  /** Lê o código primeiro: abre o produto que já tem esse código ou um novo já preenchido. */
  const lerDaLista = async (codigo) => {
    setLendo(false);
    try {
      const r = await consultarCodigo(codigo);
      if (r.existente) { setEditando(paraEdicao(r.existente)); toast(`Este código já é do produto “${r.existente.nome}”`); return; }
      setEditando(comDadosDoCodigo(VAZIO, r));
      toast(avisoCodigo(r));
    } catch (e) { toast(e.message); setEditando({ ...VAZIO, codigoBarras: codigo }); }
  };
  const salvo = async (r) => { setEditando(null); toast(`“${r.nome}” salvo`); await carregar(); recarregar(); };
  const remover = async (p) => {
    if (!confirm(`Remover “${p.nome}”? Produtos que já foram vendidos são apenas ocultados.`)) return;
    try { await api(`/api/admin/produtos/${p.id}`, { method: "DELETE" }); toast("Produto removido"); await carregar(); recarregar(); }
    catch (e) { toast(e.message); }
  };
  const filtrados = useMemo(() => (lista || []).filter((p) => (p.nome + (p.categoriaNome || "")).toLowerCase().includes(busca.toLowerCase())), [lista, busca]);

  return (
    <>
      <Topo titulo="Produtos">
        <input className="chip" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn btn-dark btn-sm" onClick={() => setLendo(true)}>📷 Cadastrar pelo código</button>
        <button className="btn btn-gold btn-sm" onClick={() => setEditando(VAZIO)}>+ Novo produto</button>
      </Topo>
      {lista === null ? <p className="hand">Carregando…</p> : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th /><th>Produto</th><th>Categoria</th><th className="num">Preço</th><th className="num">Estoque</th><th className="num">Vendidos</th><th /></tr></thead>
            <tbody>
              {filtrados.map((d) => {
                const p = produtoUI(d);
                return (
                  <tr key={d.id} className={d.ativo ? "" : "off"}>
                    <td><div className="thumb" style={{ background: p.bg }}><Art p={p} /></div></td>
                    <td><b>{d.nome}</b><br /><small>{[d.ativo ? null : "Oculto", d.personalizavel && "Personalizável", d.novidade && "Lançamento"].filter(Boolean).join(" · ")}</small></td>
                    <td>{d.categoriaNome || "—"}</td>
                    <td className="num">{p.old && <s style={{ color: "var(--muted)", marginRight: ".3rem" }}>{brl(p.old)}</s>}{brl(p.price)}</td>
                    <td className="num">{d.estoque ?? "sob encomenda"}</td>
                    <td className="num">{d.vendidos}</td>
                    <td><div className="acts">
                      <button className="mini-btn" onClick={() => setEditando(paraEdicao(d))}>Editar</button>
                      <button className="mini-btn danger" onClick={() => remover(d)}>Remover</button>
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {lendo && <LeitorCodigo aoLer={lerDaLista} fechar={() => setLendo(false)} />}
      {editando && <FormProduto key={editando.id || "novo"} inicial={editando} categorias={categorias} fechar={() => setEditando(null)} salvo={salvo}
        abrir={(p) => setEditando(paraEdicao(p))} />}
    </>
  );
}

const NOVA = (paiId = "", ordem = 0) => ({ nome: "", paiId, ordem, ativo: true });
const proximaOrdem = (irmas) => (irmas.length ? Math.max(...irmas.map((c) => c.ordem)) + 1 : 0);

/**
 * Categorias em duas abas: as principais (que aparecem no menu da loja) e as subcategorias de cada uma.
 * Cada aba tem o próprio cadastro: criar, editar, ocultar e excluir.
 */
export function Categorias() {
  const { recarregar, toast } = useLoja();
  const [lista, setLista] = useState(null);
  const [produtos, setProdutos] = useState([]);
  const [aba, setAba] = useState("principais");
  const [filtroPai, setFiltroPai] = useState("");
  const [d, setD] = useState(NOVA());
  const [salvando, setSalvando] = useState(false);
  const [erroLista, setErroLista] = useState(null);

  // Falha ao carregar (sem permissão, servidor reiniciando…) aparece na tela: não pode parecer que não há categorias.
  const carregar = () => api("/api/admin/categorias")
    .then((l) => { setErroLista(null); setLista(l); })
    .catch((e) => { setErroLista(e.message || "Não foi possível carregar as categorias."); setLista((l) => l ?? []); });
  useEffect(() => {
    carregar();
    api("/api/admin/produtos").then(setProdutos).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const principais = lista || [];
  const qtdProdutos = useMemo(() => {
    const m = new Map();
    produtos.forEach((p) => p.categoriaId && m.set(p.categoriaId, (m.get(p.categoriaId) || 0) + 1));
    return m;
  }, [produtos]);
  const subsDe = (paiId) => principais.find((c) => c.id === Number(paiId))?.filhas || [];
  const nomePai = (paiId) => principais.find((c) => c.id === Number(paiId))?.nome || "";

  const novaPrincipal = () => setD(NOVA("", proximaOrdem(principais)));
  const novaSub = (paiId = filtroPai || principais[0]?.id || "") => setD(NOVA(String(paiId), proximaOrdem(subsDe(paiId))));
  const trocarAba = (a) => { setAba(a); if (a === "principais") novaPrincipal(); else novaSub(); };
  // Ao carregar a lista pela primeira vez, a ordem sugerida já vem preenchida.
  useEffect(() => { if (lista && !d.id && !d.nome) aba === "principais" ? novaPrincipal() : novaSub(); }, [lista]); // eslint-disable-line react-hooks/exhaustive-deps

  const subir = () => document.querySelector(".cat-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const editar = (c) => {
    setAba(c.paiId ? "subcategorias" : "principais");
    setD({ id: c.id, nome: c.nome, paiId: c.paiId ? String(c.paiId) : "", ordem: c.ordem, ativo: c.ativo });
    setTimeout(subir, 0);
  };
  const cancelar = () => (aba === "principais" ? novaPrincipal() : novaSub(d.paiId));

  const salvar = async (e) => {
    e.preventDefault();
    if (aba === "subcategorias" && !d.paiId) { toast("Escolha a categoria principal"); return; }
    setSalvando(true);
    try {
      const body = { nome: d.nome.trim(), paiId: aba === "subcategorias" ? Number(d.paiId) : null, ordem: Number(d.ordem) || 0, ativo: d.ativo };
      await api(d.id ? `/api/admin/categorias/${d.id}` : "/api/admin/categorias", { method: d.id ? "PUT" : "POST", body });
      toast(d.id ? "Categoria atualizada" : aba === "principais" ? "Categoria principal criada" : "Subcategoria criada");
      const pai = d.paiId;
      const nova = await api("/api/admin/categorias");
      setLista(nova);
      recarregar();
      if (aba === "principais") setD(NOVA("", proximaOrdem(nova)));
      else setD(NOVA(pai, proximaOrdem(nova.find((c) => c.id === Number(pai))?.filhas || [])));
    } catch (err) { toast(err.message); }
    finally { setSalvando(false); }
  };

  const remover = async (c) => {
    const subs = c.filhas?.length || 0, qtd = qtdProdutos.get(c.id) || 0;
    if (subs || qtd) {
      toast(`“${c.nome}” tem ${[subs && `${subs} subcategoria(s)`, qtd && `${qtd} produto(s)`].filter(Boolean).join(" e ")}. Mova antes de excluir, ou apenas oculte.`);
      return;
    }
    if (!confirm(`Excluir a categoria “${c.nome}”?`)) return;
    try {
      await api(`/api/admin/categorias/${c.id}`, { method: "DELETE" });
      toast("Categoria excluída");
      if (d.id === c.id) cancelar();
      await carregar(); recarregar();
    } catch (err) { toast(err.message); }
  };

  const alternarVisivel = async (c) => {
    try {
      await api(`/api/admin/categorias/${c.id}`, { method: "PUT", body: { nome: c.nome, paiId: c.paiId || null, ordem: c.ordem, ativo: !c.ativo } });
      toast(c.ativo ? "Categoria oculta na loja" : "Categoria visível na loja");
      await carregar(); recarregar();
    } catch (err) { toast(err.message); }
  };

  const verSubs = (c) => { setAba("subcategorias"); setFiltroPai(String(c.id)); novaSub(c.id); };

  const acoes = (c) => (
    <div className="acts">
      <button className="mini-btn" onClick={() => editar(c)}>Editar</button>
      <button className="mini-btn" onClick={() => alternarVisivel(c)}>{c.ativo ? "Ocultar" : "Mostrar"}</button>
      <button className="mini-btn danger" onClick={() => remover(c)}>Excluir</button>
    </div>
  );
  const nomeCel = (c) => <><b>{c.nome}</b>{!c.ativo && <small className="status CANCELADO" style={{ marginLeft: ".4rem" }}>oculta</small>}</>;

  const subsVisiveis = principais.filter((p) => !filtroPai || p.id === Number(filtroPai));
  const principal = aba === "principais";

  return (
    <>
      <Topo titulo="Categorias" />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={principal} onClick={() => trocarAba("principais")}>Categorias principais ({principais.length})</button>
        <button role="tab" aria-selected={!principal} onClick={() => trocarAba("subcategorias")}>
          Subcategorias ({principais.reduce((t, c) => t + c.filhas.length, 0)})
        </button>
      </div>

      <form className="form cat-form" onSubmit={salvar} style={{ marginBottom: "1.4rem" }}>
        <h3>{d.id ? `Editar ${principal ? "categoria principal" : "subcategoria"}` : principal ? "Nova categoria principal" : "Nova subcategoria"}</h3>
        <p style={{ color: "var(--muted)", margin: 0 }}>
          {principal
            ? "As categorias principais aparecem no menu da loja, na ordem abaixo (menor número primeiro)."
            : "As subcategorias aparecem dentro da categoria principal escolhida."}
        </p>
        <div className="row">
          {!principal && (
            <label>Categoria principal
              <select required value={d.paiId} onChange={(e) => setD({ ...d, paiId: e.target.value, ...(d.id ? {} : { ordem: proximaOrdem(subsDe(e.target.value)) }) })}>
                <option value="" disabled>Escolha…</option>
                {principais.filter((c) => c.id !== d.id).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
          )}
          <label>Nome<input required maxLength={80} value={d.nome} placeholder={principal ? "Ex.: Para Ela" : "Ex.: Bolsas e Mochilas"}
            onChange={(e) => setD({ ...d, nome: e.target.value })} /></label>
          <label>Ordem no menu<input type="number" min={0} value={d.ordem} onChange={(e) => setD({ ...d, ordem: e.target.value })} /></label>
          <label className="nfc-check" style={{ alignSelf: "end" }}>
            <input type="checkbox" checked={d.ativo} onChange={(e) => setD({ ...d, ativo: e.target.checked })} /> Visível na loja
          </label>
        </div>
        {d.nome.trim() && <small style={{ color: "var(--muted)" }}>
          Na loja: {principal ? <b>{d.nome.trim()}</b> : <>{nomePai(d.paiId) || "…"} › <b>{d.nome.trim()}</b></>}
        </small>}
        <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
          <button className="btn btn-gold btn-sm" disabled={salvando}>{salvando ? "Salvando…" : d.id ? "Salvar alterações" : principal ? "Adicionar categoria principal" : "Adicionar subcategoria"}</button>
          {d.id && <button type="button" className="btn btn-line btn-sm" onClick={cancelar}>Cancelar edição</button>}
        </div>
      </form>

      {erroLista && (
        <div className="alert" style={{ display: "flex", gap: ".8rem", alignItems: "center", flexWrap: "wrap", marginBottom: "1rem" }}>
          <span>Não consegui carregar as categorias: {erroLista}</span>
          <button className="btn btn-line btn-sm" onClick={carregar}>Tentar de novo</button>
        </div>
      )}
      {lista === null ? <p className="hand">Carregando…</p> : principal ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Categoria principal</th><th>Endereço</th><th className="num">Subcategorias</th><th className="num">Produtos</th><th className="num">Ordem</th><th /></tr></thead>
            <tbody>
              {principais.map((c) => (
                <tr key={c.id} className={(c.ativo ? "" : "off") + (d.id === c.id ? " sel" : "")}>
                  <td>{nomeCel(c)}</td>
                  <td><small>{c.slug}</small></td>
                  <td className="num"><button className="mini-btn" onClick={() => verSubs(c)} title="Ver e adicionar subcategorias">{c.filhas.length} ›</button></td>
                  <td className="num">{qtdProdutos.get(c.id) || 0}</td>
                  <td className="num">{c.ordem}</td>
                  <td>{acoes(c)}</td>
                </tr>
              ))}
              {!principais.length && <tr><td colSpan={6}>Nenhuma categoria ainda: cadastre a primeira acima.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
            <button className="chip" aria-pressed={!filtroPai} onClick={() => setFiltroPai("")}>Todas</button>
            {principais.map((c) => (
              <button key={c.id} className="chip" aria-pressed={filtroPai === String(c.id)}
                onClick={() => { setFiltroPai(String(c.id)); if (!d.id) novaSub(c.id); }}>{c.nome} ({c.filhas.length})</button>
            ))}
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Subcategoria</th><th>Categoria principal</th><th>Endereço</th><th className="num">Produtos</th><th className="num">Ordem</th><th /></tr></thead>
              <tbody>
                {subsVisiveis.flatMap((p) => p.filhas.map((c) => (
                  <tr key={c.id} className={(c.ativo ? "" : "off") + (d.id === c.id ? " sel" : "")}>
                    <td>{nomeCel(c)}</td>
                    <td>{p.nome}</td>
                    <td><small>{c.slug}</small></td>
                    <td className="num">{qtdProdutos.get(c.id) || 0}</td>
                    <td className="num">{c.ordem}</td>
                    <td>{acoes(c)}</td>
                  </tr>
                )))}
                {!subsVisiveis.some((p) => p.filhas.length) && <tr><td colSpan={6}>Nenhuma subcategoria aqui ainda: cadastre acima.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
