export function usableDraft(text: string, locale: string) {
  if (!text.trim() || text.includes("�") || /(.{1,10})\1{3,}/u.test(text))
    return false;
  if (locale.startsWith("hi")) return /\p{Script=Devanagari}/u.test(text);
  if (locale.startsWith("te")) return /\p{Script=Telugu}/u.test(text);
  return true;
}
export function technicalQuery(input: string) {
  const digits = "०१२३४५६७८९౦౧౨౩౪౫౬౭౮౯";
  return input
    .normalize("NFC")
    .replace(/[०-९౦-౯]/gu, (x) => String(digits.indexOf(x) % 10))
    .replace(/जी\s*पी\s*एस|జీ?\s*పీ\s*ఎస్|జి\s*పి\s*ఎస్/gu, "GPS")
    .replace(/(\d+)\s*(?:दशमलव|పాయింట్|point)\s*(\d+)/giu, "$1.$2")
    .replace(
      /(\d+(?:\.\d+)?\s*(?:मीटर(?:ों)?|మీటర్లు|మీటరు))\s*(?:नहीं|కాదు)/gu,
      "",
    );
}
