import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import Logo from "../components/Logo";
import { Entrega, Itens } from "../pages/Pedido";
import { api } from "../lib/api";
import { useLoja } from "../lib/store";
import { brl, dataHora, PAGAMENTO, STATUS } from "../lib/util";

export function AdminLayout() {
  const { usuario, sair } = useLoja();
  const nav = useNavigate();
  const admin = usuario.perfil === "ADMIN";
  const { pathname } = useLocation();
  // No celular o menu é uma faixa que rola para o lado: mantém a tela aberta à vista.
  useEffect(() => { document.querySelector(".adm-side nav a.active")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [pathname]);
  return (
    <div className="adm">
      <aside className="adm-side">
        <Link className="foot-logo" to="/" aria-label="Ver a loja"><Logo /></Link>
        <nav>
          <NavLink to="/admin" end>Visão geral</NavLink>
          <NavLink to="/admin/pedidos">Pedidos</NavLink>
          <NavLink to="/admin/produtos">Produtos</NavLink>
          <NavLink to="/admin/nfc">Placas QR / NFC</NavLink>
          <NavLink to="/admin/categorias">Categorias</NavLink>
          {admin && <NavLink to="/admin/usuarios">Usuários</NavLink>}
          {admin && <NavLink to="/admin/ofertas">Ofertas e promoções</NavLink>}
          {admin && <NavLink to="/admin/interessados">Interessados</NavLink>}
          {admin && <NavLink to="/admin/loja">Dados da loja</NavLink>}
        </nav>
        <div className="who">
          <span>{usuario.nome}<br /><b style={{ color: "var(--brand)" }}>{usuario.perfil === "ADMIN" ? "Administrador" : "Técnico"}</b></span>
          <Link to="/">Ver a loja</Link>
          <Link to="/minha-conta">Minha conta</Link>
          <button onClick={() => { sair(); nav("/"); }}>Sair</button>
        </div>
      </aside>
      <main className="adm-main"><Suspense fallback={<p className="hand">Carregando…</p>}><Outlet /></Suspense></main>
    </div>
  );
}

export function Topo({ titulo, children }) {
  return <div className="adm-top"><h1>{titulo}</h1><div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>{children}</div></div>;
}

export function Painel() {
  const { usuario } = useLoja();
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(null);
  useEffect(() => { api("/api/admin/painel").then(setD).catch((e) => setErro(e.message)); }, []);
  if (erro) return <div className="alert">{erro}</div>;
  if (!d) return <p className="hand">Carregando…</p>;
  const k = [["Faturamento (pagos)", brl(d.faturamento)], ["Aguardando pagamento", d.aguardandoPagamento], ["Pagos (a produzir)", d.pagos],
    ["Em produção", d.emProducao], ["Saíram para entrega", d.enviados], ["Produtos ativos", d.produtosAtivos], ["Contas cadastradas", d.clientes]];
  return (
    <>
      <Topo titulo="Visão geral">
        {usuario.perfil === "ADMIN" && <>
          <Link className="btn btn-dark btn-sm" to="/admin/ofertas?nova=1">+ Nova oferta / promoção</Link>
          <Link className="btn btn-line btn-sm" to="/cartaz" target="_blank">Imprimir cartaz do QR Code</Link>
        </>}
        <Link className="btn btn-gold btn-sm" to="/admin/produtos?novo=1">+ Novo produto</Link>
      </Topo>
      <div className="cards">{k.map(([t, v]) => <div className="kpi" key={t}><span>{t}</span><b>{v}</b></div>)}</div>
      <h3 style={{ marginBottom: ".8rem" }}>Últimos pedidos</h3>
      <TabelaPedidos pedidos={d.ultimosPedidos} />
    </>
  );
}

function TabelaPedidos({ pedidos, aoMudar, aoExcluir }) {
  const { toast, usuario } = useLoja();
  const [aberto, setAberto] = useState(null);
  const mudar = async (p, status) => {
    if (status === "CANCELADO" && !confirm(`Cancelar o pedido ${p.codigo}? O estoque será devolvido. Se já foi pago, faça o estorno no Mercado Pago.`)) return;
    try {
      const r = await api(`/api/admin/pedidos/${p.codigo}/status`, { method: "PATCH", body: { status } });
      aoMudar?.(r);
      toast(`Pedido ${p.codigo}: ${STATUS[r.status]}`);
    } catch (e) { toast(e.message); }
  };
  const excluir = async (p) => {
    if (!confirm(`Excluir o pedido ${p.codigo} e todos os seus dados? Essa ação não pode ser desfeita.`)) return;
    try {
      await api(`/api/admin/pedidos/${p.codigo}`, { method: "DELETE" });
      aoExcluir?.(p.codigo);
      toast(`Pedido ${p.codigo} excluído`);
    } catch (e) { toast(e.message); }
  };
  if (!pedidos.length) return <p style={{ color: "var(--muted)" }}>Nenhum pedido por aqui.</p>;
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead><tr><th>Pedido</th><th>Cliente</th><th>Pagamento</th><th>Entrega</th><th className="num">Total</th><th>Status</th><th /></tr></thead>
        <tbody>
          {pedidos.map((p) => [
            <tr key={p.codigo}>
              <td><b>{p.codigo}</b><br /><small>{dataHora(p.criadoEm)}</small></td>
              <td>{p.clienteNome}<br /><small>{p.clienteEmail}</small></td>
              <td>{PAGAMENTO[p.formaPagamento]}</td>
              <td>{p.tipoEntrega === "RETIRADA" ? "Retirada" : `${p.bairro || ""} · ${p.cidade || ""}`}</td>
              <td className="num">{brl(p.total)}</td>
              <td>{aoMudar && p.status !== "CANCELADO" ? (
                <select value={p.status} onChange={(e) => mudar(p, e.target.value)} aria-label={"Status do pedido " + p.codigo}>
                  {Object.entries(STATUS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              ) : <span className={"status " + p.status}>{STATUS[p.status]}</span>}</td>
              <td>
                <button className="mini-btn" onClick={() => setAberto(aberto === p.codigo ? null : p.codigo)}>{aberto === p.codigo ? "Fechar" : "Detalhes"}</button>
                {aoExcluir && usuario.perfil === "ADMIN" && <button className="mini-btn danger" onClick={() => excluir(p)}>Excluir</button>}
              </td>
            </tr>,
            aberto === p.codigo && (
              <tr key={p.codigo + "-d"}><td colSpan={7}>
                <div className="detail">
                  <Itens p={p} />
                  <Entrega p={p} />
                  {p.mensagemCartao && <p><b>Mensagem do cartão:</b> “{p.mensagemCartao}”</p>}
                  {p.observacoes && <p><b>Observações:</b> {p.observacoes}</p>}
                </div>
              </td></tr>
            ),
          ])}
        </tbody>
      </table>
    </div>
  );
}

export function Pedidos() {
  const [status, setStatus] = useState("");
  const [lista, setLista] = useState(null);
  useEffect(() => { setLista(null); api("/api/admin/pedidos" + (status ? "?status=" + status : "")).then(setLista).catch(() => setLista([])); }, [status]);
  return (
    <>
      <Topo titulo="Pedidos" />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={status === ""} onClick={() => setStatus("")}>Todos</button>
        {Object.entries(STATUS).map(([v, t]) => <button key={v} role="tab" aria-selected={status === v} onClick={() => setStatus(v)}>{t}</button>)}
      </div>
      {lista === null ? <p className="hand">Carregando…</p> : (
        <TabelaPedidos pedidos={lista}
          aoMudar={(r) => setLista(lista.map((p) => (p.codigo === r.codigo ? r : p)))}
          aoExcluir={(codigo) => setLista(lista.filter((p) => p.codigo !== codigo))} />
      )}
    </>
  );
}

const PERFIS = { ADMIN: "Administrador", TECNICO: "Técnico", USUARIO: "Usuário" };
const semAcento = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function Usuarios() {
  const { usuario, toast } = useLoja();
  const [lista, setLista] = useState(null);
  const [busca, setBusca] = useState("");
  const [perfil, setPerfil] = useState("");
  const [situacao, setSituacao] = useState("");
  const [form, setForm] = useState(null); // null = fechado; {} = novo; usuário = editando
  useEffect(() => { api("/api/admin/usuarios").then(setLista).catch((e) => { setLista([]); toast(e.message); }); }, [toast]);

  const ordenar = (l) => [...l].sort((a, b) => a.nome.localeCompare(b.nome));
  const trocar = (u) => setLista((l) => ordenar(l.map((x) => (x.id === u.id ? u : x))));
  const alterar = async (u, patch) => {
    try { trocar(await api(`/api/admin/usuarios/${u.id}`, { method: "PATCH", body: patch })); toast("Usuário atualizado"); }
    catch (e) { toast(e.message); }
  };
  const excluir = async (u) => {
    if (!confirm(`Excluir a conta de “${u.nome}” (${u.email})?\n\nIsso não pode ser desfeito.`)) return;
    try {
      await api(`/api/admin/usuarios/${u.id}`, { method: "DELETE" });
      setLista((l) => l.filter((x) => x.id !== u.id));
      if (form?.id === u.id) setForm(null);
      toast(`${u.nome} excluído(a)`);
    } catch (e) { toast(e.message); }
  };
  const editar = (u) => { setForm(u); setTimeout(() => document.querySelector(".usu-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); };

  const termo = semAcento(busca.trim());
  const digitos = busca.replace(/\D/g, "");
  const todos = lista || [];
  const filtrados = todos.filter((u) =>
    (!perfil || u.perfil === perfil) && (!situacao || (situacao === "ativos") === u.ativo) &&
    (!termo || semAcento(u.nome + " " + u.email).includes(termo) || (digitos.length >= 3 && (u.telefone || "").replace(/\D/g, "").includes(digitos))));
  const conta = (p) => todos.filter((u) => u.perfil === p).length;

  return (
    <>
      <Topo titulo="Usuários e perfis">
        <button className="btn btn-gold btn-sm" onClick={() => setForm(form && !form.id ? null : {})}>{form && !form.id ? "Fechar" : "+ Novo usuário"}</button>
      </Topo>
      <p style={{ color: "var(--muted)", marginBottom: "1rem", maxWidth: "70ch" }}>
        <b>Administrador</b>: acesso total. <b>Técnico</b>: cadastra produtos e categorias e cuida dos pedidos (produção e entrega). <b>Usuário</b>: cliente da loja.
      </p>

      {form && <FormUsuario key={form.id || "novo"} inicial={form} propria={form.id === usuario.id} fechar={() => setForm(null)}
        salvo={(u, novo) => { if (novo) setLista((l) => ordenar([...l, u])); else trocar(u); setForm(null); }} />}

      <div className="usu-filtros">
        <input className="chip" type="search" placeholder="Pesquisar nome, e-mail ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)}
          aria-label="Pesquisar usuários" style={{ minWidth: "min(100%, 280px)", flex: 1, cursor: "text" }} />
        <button className="chip" aria-pressed={!perfil} onClick={() => setPerfil("")}>Todos ({todos.length})</button>
        {Object.entries(PERFIS).map(([v, t]) => <button key={v} className="chip" aria-pressed={perfil === v} onClick={() => setPerfil(perfil === v ? "" : v)}>{t} ({conta(v)})</button>)}
        <select className="chip" value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação">
          <option value="">Ativos e inativos</option><option value="ativos">Só ativos</option><option value="inativos">Só inativos</option>
        </select>
      </div>

      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Telefone</th><th className="num">Pontos</th><th>Perfil</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {lista === null && <tr><td colSpan={7}>Carregando…</td></tr>}
            {filtrados.map((u) => {
              const eu = u.id === usuario.id;
              return (
                <tr key={u.id} className={(u.ativo ? "" : "off") + (form?.id === u.id ? " sel" : "")}>
                  <td><b>{u.nome}</b>{eu && <small> (você)</small>}</td><td>{u.email}</td><td>{u.telefone}</td><td className="num">{u.pontos}</td>
                  <td>
                    <select value={u.perfil} disabled={eu} onChange={(e) => alterar(u, { perfil: e.target.value })} aria-label={"Perfil de " + u.nome}>
                      {Object.entries(PERFIS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                  </td>
                  <td><button className={"mini-btn" + (u.ativo ? " danger" : "")} disabled={eu} onClick={() => alterar(u, { ativo: !u.ativo })}
                    title={u.ativo ? "Bloquear o acesso desta conta" : "Liberar o acesso desta conta"}>{u.ativo ? "Desativar" : "Reativar"}</button></td>
                  <td><div className="acts">
                    <button className="mini-btn" onClick={() => editar(u)}>Editar</button>
                    <button className="mini-btn danger" disabled={eu} onClick={() => excluir(u)}>Excluir</button>
                  </div></td>
                </tr>
              );
            })}
            {lista !== null && !filtrados.length && <tr><td colSpan={7}>Nenhum usuário encontrado{busca && <> para “{busca}”</>}.</td></tr>}
          </tbody>
        </table>
      </div>
      {lista !== null && <small style={{ color: "var(--muted)" }}>{filtrados.length} de {todos.length} usuário(s). Quem já fez pedidos não pode ser excluído (o histórico de vendas fica): use desativar.</small>}
    </>
  );
}

/** Cadastro e edição de usuário. Na edição, a senha em branco mantém a atual. */
function FormUsuario({ inicial, propria, fechar, salvo }) {
  const { toast } = useLoja();
  const novo = !inicial.id;
  const [f, setF] = useState({ nome: inicial.nome || "", email: inicial.email || "", telefone: inicial.telefone || "",
    perfil: inicial.perfil || "TECNICO", ativo: inicial.ativo ?? true, senha: "" });
  const [erro, setErro] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const salvar = async (e) => {
    e.preventDefault();
    setErro(null); setEnviando(true);
    try {
      const u = novo
        ? await api("/api/admin/usuarios", { method: "POST", body: { nome: f.nome, email: f.email, telefone: f.telefone, perfil: f.perfil, senha: f.senha } })
        : await api(`/api/admin/usuarios/${inicial.id}`, { method: "PUT",
          body: { nome: f.nome, email: f.email, telefone: f.telefone, perfil: f.perfil, ativo: f.ativo, novaSenha: f.senha || null } });
      toast(novo ? `${u.nome} cadastrado(a)` : "Alterações salvas");
      salvo(u, novo);
    } catch (err) { setErro(err.message); }
    finally { setEnviando(false); }
  };
  return (
    <form className="form usu-form" onSubmit={salvar} style={{ maxWidth: 820, marginBottom: "1.4rem" }}>
      <h3>{novo ? "Novo usuário" : `Editar ${inicial.nome}`}</h3>
      {erro && <div className="alert">{erro}</div>}
      <div className="row">
        <label>Nome<input required maxLength={120} autoFocus {...campo("nome")} /></label>
        <label>E-mail<input required type="email" maxLength={160} {...campo("email")} /></label>
        <label>Telefone<input type="tel" maxLength={30} placeholder="(98) 90000-0000" {...campo("telefone")} /></label>
        <label>Perfil
          <select {...campo("perfil")} disabled={propria}>
            <option value="USUARIO">Usuário (cliente)</option><option value="TECNICO">Técnico</option><option value="ADMIN">Administrador</option>
          </select>
          {propria && <small>Você não pode mudar o próprio perfil.</small>}
        </label>
        <label>{novo ? "Senha inicial" : "Nova senha (opcional)"}
          <input type="password" required={novo} minLength={6} maxLength={72} autoComplete="new-password" placeholder={novo ? "" : "Deixe em branco para manter"} {...campo("senha")} />
          <small>{novo ? "A pessoa pode trocar em “Minha conta”." : "Preencha só se quiser trocar a senha desta pessoa."}</small></label>
        {!novo && (
          <label className="nfc-check" style={{ alignSelf: "end" }}>
            <input type="checkbox" checked={f.ativo} disabled={propria} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Conta ativa (pode entrar na loja)
          </label>
        )}
      </div>
      <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
        <button className="btn btn-gold" disabled={enviando}>{enviando ? "Salvando…" : novo ? "Cadastrar" : "Salvar alterações"}</button>
        <button type="button" className="btn btn-line" onClick={fechar}>Cancelar</button>
      </div>
    </form>
  );
}

const CAMPOS = [
  ["whatsapp", "WhatsApp (só números, com 55 e DDD)"], ["whatsapp_exibicao", "WhatsApp (como aparece no site)"], ["email", "E-mail"],
  ["instagram", "Instagram (sem @)"], ["site", "Site"], ["horario_resumo", "Dias de funcionamento"],
  ["loja1_nome", "Loja 1 – nome"], ["loja1_horario", "Loja 1 – horários", true], ["loja2_nome", "Loja 2 – nome"], ["loja2_horario", "Loja 2 – horários", true],
  ["cidade_entrega", "Cidade com frete local"], ["frete_cidade", "Frete na cidade (R$)"], ["frete_brasil", "Frete para outras cidades (R$)"],
  ["aviso_topo", "Aviso na barra do topo (quando não há oferta)"],
];

export function DadosLoja() {
  const { recarregar, toast } = useLoja();
  const [d, setD] = useState(null);
  useEffect(() => { api("/api/admin/configuracoes").then(setD); }, []);
  if (!d) return <p className="hand">Carregando…</p>;
  const salvar = async (e) => {
    e.preventDefault();
    try { setD(await api("/api/admin/configuracoes", { method: "PUT", body: d })); await recarregar(); toast("Dados da loja salvos"); }
    catch (err) { toast(err.message); }
  };
  return (
    <>
      <Topo titulo="Dados da loja" />
      <form className="form" onSubmit={salvar} style={{ maxWidth: 760 }}>
        <div className="row">
          {CAMPOS.map(([k, t, multi]) => (
            <label key={k}>{t}{multi
              ? <textarea value={d[k] || ""} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
              : <input value={d[k] || ""} onChange={(e) => setD({ ...d, [k]: e.target.value })} />}</label>
          ))}
        </div>
        <button className="btn btn-gold">Salvar</button>
      </form>
    </>
  );
}
