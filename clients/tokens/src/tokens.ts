export type TokenName =
  | "bg"
  | "surface"
  | "sunk"
  | "text"
  | "textMuted"
  | "border"
  | "controlBorder"
  | "accent"
  | "accentSoft"
  | "onAccent"
  | "given"
  | "givenBg"
  | "due"
  | "dueBg"
  | "missed"
  | "missedBg"
  | "away"
  | "awayBg"
  | "inactive"
  | "inactiveBg"
  | "bannerBg"
  | "bannerFg";

export type Theme = Record<TokenName, string>;

export const tokens: { light: Theme; dark: Theme } = {
  light: {
    bg: "#F7F9FA",
    surface: "#FFFFFF",
    sunk: "#EEF2F4",
    text: "#14212B",
    textMuted: "#4A5A66",
    border: "#D5DDE3",
    controlBorder: "#6B7A86",
    accent: "#0B6E69",
    accentSoft: "#E2F1EF",
    onAccent: "#FFFFFF",
    given: "#1F7A3A",
    givenBg: "#E6F4EA",
    due: "#7A4F00",
    dueBg: "#FFF4D6",
    missed: "#B3261E",
    missedBg: "#FCE8E6",
    away: "#1D5FA8",
    awayBg: "#E3EEFA",
    inactive: "#5F6B73",
    inactiveBg: "#EEF1F3",
    bannerBg: "#B3261E",
    bannerFg: "#FFFFFF",
  },
  dark: {
    bg: "#0E161C",
    surface: "#15212A",
    sunk: "#1A2731",
    text: "#E6EDF2",
    textMuted: "#A3B1BC",
    border: "#2A3A46",
    controlBorder: "#7F8E99",
    accent: "#4FC1B9",
    accentSoft: "#143331",
    onAccent: "#0E161C",
    given: "#7DD69A",
    givenBg: "#12301C",
    due: "#F5C566",
    dueBg: "#3A2C08",
    missed: "#FF8A80",
    missedBg: "#3D1512",
    away: "#8DB8F2",
    awayBg: "#10263F",
    inactive: "#9AA7B0",
    inactiveBg: "#1C2830",
    bannerBg: "#8C1D18",
    bannerFg: "#FFFFFF",
  },
};
