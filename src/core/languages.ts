/** Subset of GitHub's linguist colours — enough for the most common languages. */
export const languageColors: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572a5",
  Java: "#b07219",
  Go: "#00add8",
  Rust: "#dea584",
  "C++": "#f34b7d",
  C: "#555555",
  "C#": "#178600",
  PHP: "#4f5d95",
  Ruby: "#701516",
  Swift: "#f05138",
  Kotlin: "#a97bff",
  Dart: "#00b4ab",
  Shell: "#89e051",
  HTML: "#e34c26",
  CSS: "#563d7c",
  SCSS: "#c6538c",
  Vue: "#41b883",
  Svelte: "#ff3e00",
  Lua: "#000080",
  Scala: "#c22d40",
  Haskell: "#5e5086",
  Elixir: "#6e4a7e",
  Clojure: "#db5855",
  "Objective-C": "#438eff",
  R: "#198ce7",
  Jupyter: "#da5b0b",
  "Jupyter Notebook": "#da5b0b",
  Dockerfile: "#384d54",
  Makefile: "#427819",
  Nix: "#7e7eff",
  Zig: "#ec915c",
  Perl: "#0298c3",
  PowerShell: "#012456",
  TeX: "#3d6117",
  Vim: "#199f4b",
  "Vim Script": "#199f4b",
  MDX: "#fcb32c",
  Astro: "#ff5a03",
  Solidity: "#aa6746",
};

export const FALLBACK_LANGUAGE_COLOR = "#8b949e";
export const OTHER_LANGUAGE_COLOR = "#6e7681";

export function colorForLanguage(name: string): string {
  return languageColors[name] ?? FALLBACK_LANGUAGE_COLOR;
}
