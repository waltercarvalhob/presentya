import QRCode from "qrcode";

// Placa de 10 × 15 cm a 300 dpi. A mesma imagem serve para ver, baixar e imprimir.
const MM = 300 / 25.4;
const mm = (v) => v * MM;
const LARGURA = 100, ALTURA = 150;
const QR = { x: 15, y: 50, lado: 70, borda: 3 };
const AMARELO = "#F2C200", PRETO = "#111111";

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

function caixa(ctx, x, y, lado, raio) {
  ctx.beginPath();
  ctx.moveTo(x + raio, y);
  ctx.arcTo(x + lado, y, x + lado, y + lado, raio);
  ctx.arcTo(x + lado, y + lado, x, y + lado, raio);
  ctx.arcTo(x, y + lado, x, y, raio);
  ctx.arcTo(x, y, x + lado, y, raio);
  ctx.closePath();
}

/** Selo NFC centrado logo fora do canto do fundo branco: não pode encostar nos quadrados do QR. */
function selo(ctx) {
  ctx.save();
  ctx.translate(mm(QR.x + QR.lado + 1), mm(QR.y - 1));
  ctx.beginPath(); ctx.arc(0, 0, mm(7.5), 0, Math.PI * 2); ctx.fillStyle = AMARELO; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, mm(6.5), 0, Math.PI * 2); ctx.fillStyle = PRETO; ctx.fill();
  ctx.strokeStyle = AMARELO; ctx.lineWidth = mm(0.85); ctx.lineCap = "round";
  for (const raio of [1.8, 3.8, 5.8]) {
    ctx.beginPath(); ctx.arc(mm(-3), 0, mm(raio), -Math.PI / 4, Math.PI / 4); ctx.stroke();
  }
  ctx.restore();
}

/** Desenha a placa completa (marca, chamada, QR Code e legenda) e devolve um PNG em data URL. */
export async function desenharPlaca({ link, chamada, comNfc }) {
  const qr = document.createElement("canvas");
  await Promise.all([
    QRCode.toCanvas(qr, link, { width: Math.round(mm(QR.lado - 2 * QR.borda)), margin: 2, errorCorrectionLevel: "M" }),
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

  fonte(700, 6.2);
  const linhas = quebrarLinhas(ctx, chamada, mm(74));
  linhas.forEach((l, i) => ctx.fillText(l, meio, mm(38.5 + (i - (linhas.length - 1) / 2) * 7.4)));

  ctx.fillStyle = "#fff"; caixa(ctx, mm(QR.x), mm(QR.y), mm(QR.lado), mm(5)); ctx.fill();
  ctx.drawImage(qr, Math.round(mm(QR.x + QR.borda)), Math.round(mm(QR.y + QR.borda)));
  if (comNfc) selo(ctx);

  ctx.fillStyle = PRETO; fonte(600, 3.8);
  const legenda = comNfc ? ["Encoste o celular no código", "ou aponte a câmera"] : ["Aponte a câmera do celular para o código"];
  legenda.forEach((l, i) => ctx.fillText(l, meio, mm(131 + i * 5.6)));
  return tela.toDataURL("image/png");
}
