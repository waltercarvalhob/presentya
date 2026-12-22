import QRCode from "qrcode";

// Placa de 10 × 15 cm a 300 dpi. A mesma imagem serve para ver, baixar e imprimir.
const MM = 300 / 25.4;
const mm = (v) => v * MM;
const LARGURA = 100, ALTURA = 150;
const AMARELO = "#F2C200", PRETO = "#111111";
const BORDA_QR = 3;

/** Só QR Code: código grande no meio. Com NFC: código menor e, embaixo, o círculo onde o adesivo vai colado atrás. */
const LAYOUT = {
  qr: { qr: { x: 15, y: 50, lado: 70 } },
  nfc: { qr: { x: 22, y: 45, lado: 56 }, alvo: { x: 23.5, y: 122, raio: 13.5 } },
};

/** Posição do círculo do NFC na placa (mm, a partir do canto de cima à esquerda, olhando de frente). */
export const ALVO_NFC = LAYOUT.nfc.alvo;

function quebrarLinhas(ctx, texto, max) {
  const linhas = [];
  let atual = "";
  for (const palavra of texto.split(" ")) {
    const tentativa = atual ? atual + " " + palavra : palavra;
    if (atual && ctx.measureText(tentativa).width > max) { linhas.push(atual); atual = palavra; }
    else atual = tentativa;
  }
  return [...linhas, atual];
}

function retangulo(ctx, x, y, w, h, raio) {
  ctx.beginPath();
  ctx.moveTo(x + raio, y);
  ctx.arcTo(x + w, y, x + w, y + h, raio);
  ctx.arcTo(x + w, y + h, x, y + h, raio);
  ctx.arcTo(x, y + h, x, y, raio);
  ctx.arcTo(x, y, x + w, y, raio);
  ctx.closePath();
}

function ondas(ctx, cx, cy, escala, cor) {
  ctx.strokeStyle = cor; ctx.lineWidth = mm(0.95 * escala); ctx.lineCap = "round";
  for (const raio of [2, 4.2, 6.4]) {
    ctx.beginPath(); ctx.arc(mm(cx - 3.2 * escala), mm(cy), mm(raio * escala), -Math.PI / 4, Math.PI / 4); ctx.stroke();
  }
}

/** Faixa "Encoste aqui": círculo tracejado do tamanho do adesivo (até 28 mm) e o texto ao lado. */
function areaNfc(ctx, fonte) {
  const { x, y, raio } = ALVO_NFC;
  ctx.fillStyle = "#fff"; retangulo(ctx, mm(7), mm(y - 15.5), mm(86), mm(31), mm(6)); ctx.fill();
  ctx.beginPath(); ctx.arc(mm(x), mm(y), mm(raio), 0, Math.PI * 2); ctx.fillStyle = AMARELO; ctx.fill();
  ctx.setLineDash([mm(2), mm(1.4)]); ctx.lineWidth = mm(0.7); ctx.strokeStyle = PRETO; ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(mm(x), mm(y), mm(8.5), 0, Math.PI * 2); ctx.fillStyle = PRETO; ctx.fill();
  ondas(ctx, x + 0.6, y, 1, AMARELO);

  ctx.fillStyle = PRETO; ctx.textAlign = "left";
  fonte(700, 6); ctx.fillText("ENCOSTE", mm(42), mm(y - 4.5));
  ctx.fillText("AQUI", mm(42), mm(y + 2.3));
  fonte(600, 3.2); ctx.fillText("a parte de trás do celular", mm(42), mm(y + 8.4));
  ctx.textAlign = "center";
}

/** Ícone do Instagram (quadrado arredondado, lente e ponto) com o canto de cima à esquerda em (x, y) mm. */
function iconeInstagram(ctx, x, y, lado) {
  ctx.strokeStyle = PRETO; ctx.fillStyle = PRETO; ctx.lineWidth = mm(lado * 0.11);
  retangulo(ctx, mm(x), mm(y), mm(lado), mm(lado), mm(lado * 0.3)); ctx.stroke();
  ctx.beginPath(); ctx.arc(mm(x + lado / 2), mm(y + lado / 2), mm(lado * 0.23), 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(mm(x + lado * 0.76), mm(y + lado * 0.24), mm(lado * 0.07), 0, Math.PI * 2); ctx.fill();
}

/** Linha "Siga @perfil no Instagram" centralizada, com o ícone na frente. */
function linhaInstagram(ctx, fonte, meio, base, instagram) {
  fonte(700, 3.6);
  const texto = `Siga @${instagram} no Instagram`;
  const lado = 4.4, vao = 1.6;
  const largura = ctx.measureText(texto).width + mm(lado + vao);
  const x0 = meio - largura / 2;
  iconeInstagram(ctx, x0 / MM, base - lado + 0.5, lado);
  ctx.textAlign = "left"; ctx.fillText(texto, x0 + mm(lado + vao), mm(base)); ctx.textAlign = "center";
}

/** Desenha a placa completa (marca, chamada, QR Code e área do NFC) e devolve um PNG em data URL. */
export async function desenharPlaca({ link, chamada, comNfc, instagram }) {
  const { qr: Q } = comNfc ? LAYOUT.nfc : LAYOUT.qr;
  const qr = document.createElement("canvas");
  await Promise.all([
    QRCode.toCanvas(qr, link, { width: Math.round(mm(Q.lado - 2 * BORDA_QR)), margin: 2, errorCorrectionLevel: "M" }),
    document.fonts.load("700 40px Poppins", "Áá").catch(() => {}),
    document.fonts.load("600 40px Poppins", "Áá").catch(() => {}),
  ]);
  const tela = document.createElement("canvas");
  tela.width = Math.round(mm(LARGURA));
  tela.height = Math.round(mm(ALTURA));
  const ctx = tela.getContext("2d");
  const fonte = (peso, tam) => { ctx.font = `${peso} ${mm(tam)}px Poppins, Arial, sans-serif`; };
  const meio = tela.width / 2;

  ctx.fillStyle = AMARELO; ctx.fillRect(0, 0, tela.width, tela.height);
  ctx.fillStyle = PRETO; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  fonte(700, 13); ctx.fillText("presentYá", meio, mm(19));
  fonte(600, 3); ctx.fillText("ESTILO • CRIATIVIDADE", meio, mm(25.5));

  // A frase diminui sozinha até caber em duas linhas.
  let tam = comNfc ? 5.6 : 6.2, linhas;
  do { fonte(700, tam); linhas = quebrarLinhas(ctx, chamada, mm(80)); tam -= 0.2; } while (linhas.length > 2 && tam > 4);
  const centro = comNfc ? 36.5 : 38.5, passo = (tam + 0.2) * 1.18;
  linhas.forEach((l, i) => ctx.fillText(l, meio, mm(centro + (i - (linhas.length - 1) / 2) * passo)));

  ctx.fillStyle = "#fff"; retangulo(ctx, mm(Q.x), mm(Q.y), mm(Q.lado), mm(Q.lado), mm(5)); ctx.fill();
  ctx.drawImage(qr, Math.round(mm(Q.x + BORDA_QR)), Math.round(mm(Q.y + BORDA_QR)));

  ctx.fillStyle = PRETO;
  if (comNfc) {
    fonte(600, 3.3); ctx.fillText("Aponte a câmera para o código", meio, mm(Q.y + Q.lado + 4.4));
    areaNfc(ctx, fonte);
    if (instagram) linhaInstagram(ctx, fonte, meio, 143.8, instagram);
  } else {
    fonte(600, 3.8); ctx.fillText("Aponte a câmera do celular para o código", meio, mm(instagram ? 129 : 131));
    if (instagram) linhaInstagram(ctx, fonte, meio, 139, instagram);
  }
  return tela.toDataURL("image/png");
}
