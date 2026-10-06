import { mkdirSync, writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Fuel } from "lucide-react";
import sharp from "sharp";

// Reuse the product's existing Fuel mark; iOS supplies the icon corner mask.
const mark = renderToStaticMarkup(
  createElement(Fuel, {
    x: 112,
    y: 98,
    width: 288,
    height: 288,
    color: "#ffffff",
    strokeWidth: 1.8,
  }),
);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="#14417d"/><path d="M0 456h512v56H0z" fill="#e65100"/>${mark}</svg>`;
mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/pumpledger.svg", svg);
for (const [size, name] of [
  [180, "apple-touch-icon"],
  [192, "pumpledger-192"],
  [512, "pumpledger-512"],
]) {
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png()
    .toFile(`public/icons/${name}.png`);
}
console.log("PumpLedger app icons generated.");
