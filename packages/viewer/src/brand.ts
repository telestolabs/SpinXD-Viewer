import archivoFont from "@telestolabs/brand/spinxd/fonts/archivo-var.woff2?inline";
import geistMonoFont from "@telestolabs/brand/spinxd/fonts/geist-mono-var.woff2?inline";
import fontsCss from "@telestolabs/brand/spinxd/fonts.css?raw";
import spinFanSvg from "@telestolabs/brand/spinxd/icons/spin-fan.svg?raw";
import spinSparkSvg from "@telestolabs/brand/spinxd/icons/spin-spark.svg?raw";
import spinTurnSvg from "@telestolabs/brand/spinxd/icons/spin-turn.svg?raw";
import tokensCss from "@telestolabs/brand/spinxd/tokens.css?raw";

const scopeBrandTokens = (css: string): string =>
  css
    .replace(/:root\s*\{/g, ".spinxd-root {")
    .replace(/\[data-sx-theme="dark"\],\s*\.sx-theme-dark\s*\{/g, ".spinxd-root {");

const inlineBrandFonts = (css: string): string =>
  css
    .replaceAll('url("./fonts/archivo-var.woff2")', `url("${archivoFont}")`)
    .replaceAll('url("./fonts/geist-mono-var.woff2")', `url("${geistMonoFont}")`);

const shapeMarkup = (svg: string): string =>
  svg
    .replace(/<title[^>]*>[\s\S]*?<\/title>/g, "")
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .trim();

export const BRAND_TOKENS_CSS = scopeBrandTokens(tokensCss);
export const BRAND_FONTS_CSS = inlineBrandFonts(fontsCss);
export const BRAND_BASE_STYLES = `${BRAND_FONTS_CSS}\n${BRAND_TOKENS_CSS}`;
export const SPIN_FAN_SVG = spinFanSvg;
export const SPIN_TURN_SVG = spinTurnSvg;
export const SPIN_SPARK_SVG = spinSparkSvg;
export const SPIN_FAN_MARKUP = shapeMarkup(spinFanSvg);
export const SPIN_TURN_MARKUP = shapeMarkup(spinTurnSvg);
export const SPIN_SPARK_MARKUP = shapeMarkup(spinSparkSvg);
