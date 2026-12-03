import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Art } from "../lib/art";
import { useLoja } from "../lib/store";
import { brl, OCC, RM } from "../lib/util";
import { Icon } from "./nav";

const FL = { new: ["new", "Novidade"], hot: ["hot", "Mais vendido"], off: ["off", "Oferta"] };
const semHover = typeof matchMedia !== "undefined" && matchMedia("(hover:none)").matches;

const seta = (d) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d={d} /></svg>;

/** Várias fotos do mesmo produto: setas, bolinhas, deslizar o dedo e tocar para ampliar. */
function Galeria({ p }) {
  const [n, setN] = useState(0);
  const [zoom, setZoom] = useState(false);
  const toque = useRef(null);
  const total = p.fotos.length;
  const ir = (d) => setN((x) => (x + d + total) % total);
  const arrastar = {
    onTouchStart: (e) => { toque.current = e.touches[0].clientX; },
    onTouchEnd: (e) => {
      const dx = e.changedTouches[0].clientX - (toque.current ?? e.changedTouches[0].clientX);
      if (Math.abs(dx) > 40) ir(dx < 0 ? 1 : -1);
      toque.current = null;
    },
  };
  useEffect(() => {
    if (!zoom) return;
    const tecla = (e) => { if (e.key === "Escape") setZoom(false); if (e.key === "ArrowRight") ir(1); if (e.key === "ArrowLeft") ir(-1); };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  // Com a foto ampliada, a página de trás não rola.
  useEffect(() => {
    if (!zoom) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = antes; };
  }, [zoom]);
  const varias = total > 1;
  return (
    <>
      <img className="foto" src={p.fotos[n]} alt={`${p.name}, foto ${n + 1} de ${total}`} loading="lazy" {...(varias ? arrastar : {})}
        onClick={() => setZoom(true)} style={{ cursor: "zoom-in" }} />
      <button type="button" className="gal-lupa" onClick={() => setZoom(true)} aria-label={`Ampliar foto de ${p.name}`} title="Ampliar foto">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5M11 8.5v5M8.5 11h5" /></svg>
      </button>
      {varias && <>
        {/* Baixa a próxima foto antes, para a troca ser na hora. */}
        <link rel="prefetch" href={p.fotos[(n + 1) % total]} />
        <button type="button" className="gal-seta esq" onClick={() => ir(-1)} aria-label="Foto anterior">{seta("M15 6l-6 6 6 6")}</button>
        <button type="button" className="gal-seta dir" onClick={() => ir(1)} aria-label="Próxima foto">{seta("M9 6l6 6-6 6")}</button>
        <div className="gal-dots">{p.fotos.map((_, k) => <button type="button" key={k} className={k === n ? "on" : ""} onClick={() => setN(k)} aria-label={`Ver foto ${k + 1}`} />)}</div>
      </>}
      {/* Portal: o cartão inclina com o mouse (transform), o que prenderia a tela cheia dentro dele. */}
      {zoom && createPortal(
        <div className="gal-zoom" role="dialog" aria-modal="true" aria-label={`Fotos de ${p.name}`} onClick={(e) => e.target === e.currentTarget && setZoom(false)}>
          <figure className="gal-box">
            <div className="gal-palco" {...(varias ? arrastar : {})}>
              <img src={p.fotos[n]} alt={`${p.name}, foto ${n + 1} de ${total}`} />
              {varias && <>
                <button type="button" className="gal-seta esq" onClick={() => ir(-1)} aria-label="Foto anterior">{seta("M15 6l-6 6 6 6")}</button>
                <button type="button" className="gal-seta dir" onClick={() => ir(1)} aria-label="Próxima foto">{seta("M9 6l6 6-6 6")}</button>
              </>}
            </div>
            <figcaption className="gal-legenda"><b>{p.name}</b>{varias && <span>{n + 1} / {total}</span>}</figcaption>
            {varias && (
              <div className="gal-minis">
                {p.fotos.map((f, k) => (
                  <button type="button" key={k} className={k === n ? "on" : ""} onClick={() => setN(k)} aria-label={`Ver foto ${k + 1}`}><img src={f} alt="" loading="lazy" /></button>
                ))}
              </div>
            )}
            <button type="button" className="gal-fechar" onClick={() => setZoom(false)} aria-label="Fechar">×</button>
          </figure>
        </div>,
        document.body,
      )}
    </>
  );
}

export default function ProductCard({ p, i = 0, className = "", ancora = false }) {
  const { wish, toggleWish, addCart, wa } = useLoja();
  const [pop, setPop] = useState(0);
  const ref = useRef();
  const salvo = wish.includes(p.id);
  const esgotado = p.estoque === 0;
  const msg = `Olá, PresentYá! Quero comprar: ${p.name} (${brl(p.price)}). Vim pelo site.`;

  const tilt = (e) => {
    if (RM || semHover) return;
    const el = ref.current, r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 8}deg) rotateY(${(x - 0.5) * 10}deg) translateY(-6px)`;
    const a = el.querySelector(".art");
    a.style.setProperty("--mx", x * 100 + "%");
    a.style.setProperty("--my", y * 100 + "%");
  };

  return (
    <article className={"prod " + className} ref={ref} id={ancora ? "prod-" + p.id : undefined} onMouseMove={tilt} onMouseLeave={() => (ref.current.style.transform = "")}>
      <div className="art" style={{ background: p.bg, "--d": -(i % 4) * 1.1 + "s" }}>
        {p.fotos?.length ? <Galeria p={p} /> : <Art p={p} />}
        <div className="flags">
          {p.tags.map((t) => <span key={t} className={"flag " + FL[t][0]}>{FL[t][1]}</span>)}
          {p.perso && <span className="flag">Personalizável</span>}
          {esgotado && <span className="flag">Esgotado</span>}
        </div>
        <button className={"heart" + (pop ? " pop" : "")} key={pop} aria-pressed={salvo} aria-label={`Salvar ${p.name} na lista de desejos`}
          onClick={() => { toggleWish(p.id); setPop((x) => x + 1); }}>{Icon.heart}</button>
        <div className="quick"><a className="btn btn-gold" target="_blank" rel="noopener" href={wa(msg)} tabIndex={-1}>Compra rápida no WhatsApp</a></div>
      </div>
      <div className="body">
        <span className="meta">{p.occ.map((o) => OCC[o]).filter(Boolean).join(" · ") || p.categoriaNome}</span>
        <h3>{p.name}</h3>
        <p className="desc">{p.desc}</p>
        <div className="price-row">
          <span className="price">{p.old && <s>{brl(p.old)}</s>}{brl(p.price)}</span>
          <button className="btn btn-gold btn-sm" disabled={esgotado} onClick={() => addCart(p.id)}>{esgotado ? "Esgotado" : "Comprar Agora"}</button>
        </div>
      </div>
    </article>
  );
}
