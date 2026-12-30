const WALLPAPER_THEMES = [
  "theme-piano",
  "theme-guitar",
  "theme-strings",
  "theme-chess",
  "theme-connect4",
  "theme-tictactoe",
  "theme-snakes-ladders",
  "theme-checkers",
  "theme-ludo",
  "theme-instruments"
];
const WALLPAPER_STORAGE_KEY = "instrumentWallpaper";
const wallpaperButtons = [...document.querySelectorAll("[data-wallpaper]")];

function setWallpaper(theme) {
  if (!WALLPAPER_THEMES.includes(theme)) return;
  document.body.classList.remove(...WALLPAPER_THEMES);
  document.body.classList.add(theme);
  wallpaperButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.wallpaper === theme));
  });
  try {
    localStorage.setItem(WALLPAPER_STORAGE_KEY, theme);
  } catch (error) {
    console.warn("Could not save wallpaper preference", error);
  }
}

let savedWallpaper;
try {
  savedWallpaper = localStorage.getItem(WALLPAPER_STORAGE_KEY);
} catch (error) {
  console.warn("Could not read wallpaper preference", error);
}
setWallpaper(WALLPAPER_THEMES.includes(savedWallpaper) ? savedWallpaper : "theme-chess");

wallpaperButtons.forEach((button) => {
  button.addEventListener("click", () => setWallpaper(button.dataset.wallpaper));
});
