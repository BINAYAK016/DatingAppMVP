// Apply the saved canvas color while the main Expo bundle loads.
try {
  const saved=localStorage.getItem("sangai-appearance");
  if (saved==="dark" || (saved==="system" && matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.dataset.appearance = "dark";
    document.querySelector('meta[name="theme-color"]').content = "#1C171B";
  }
} catch {
  // Browsers with storage disabled can still switch appearance for the visit.
}
