export function protect(text: string) {
  const tokens: string[] = [];
  const masked = text.replace(
    /```[\s\S]*?```|`[^`]*`|https?:\/\/\S+|\[[^\]]+\]|[+−-]?\d+(?:[.,]\d+)*(?:\s?(?:kg|mm|cm|m\/s²|m²|m|N·m|Hz|s)\b)?|\b[A-Z][A-Z0-9_]+\b|[τσ²]/gu,
    (t) => {
      tokens.push(t);
      return "SARISATOKEN" + (tokens.length - 1) + "END";
    },
  );
  function restore(translated: string) {
    const order = translated.match(/SARISATOKEN\d+END/g) || [];
    if (
      order.length !== tokens.length ||
      order.some((v, i) => v !== "SARISATOKEN" + i + "END") ||
      /\p{N}/u.test(translated.replace(/SARISATOKEN\d+END/g, ""))
    )
      throw Error("Technical values changed. Translation withheld.");
    return translated.replace(/SARISATOKEN(\d+)END/g, (_, i) => tokens[+i]);
  }
  return { masked, restore };
}
