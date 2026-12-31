/**
 * Locally generated synthetic EV dashboard image used by the "Load Synthetic Sample"
 * button in the listing importer. Drawn on a canvas in the browser; no network, no
 * real vehicle data. The values shown match the default sample listing text.
 */
export interface SyntheticDashboardSample {
  dataUrl: string;
  base64: string;
  mimeType: string;
}

export function createSyntheticDashboardDataUrl(): SyntheticDashboardSample {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 400;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { dataUrl: "", base64: "", mimeType: "image/png" };
  }

  ctx.fillStyle = "#0b0f0d";
  ctx.fillRect(0, 0, 800, 400);
  ctx.strokeStyle = "#2a3a31";
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 760, 360);

  ctx.fillStyle = "#39ff88";
  ctx.font = "bold 20px monospace";
  ctx.fillText("SYNTHETIC EV DASHBOARD", 44, 62);

  ctx.fillStyle = "#e8f5ec";
  ctx.font = "bold 84px monospace";
  ctx.fillText("342 km", 44, 180);
  ctx.fillStyle = "#8fa397";
  ctx.font = "22px monospace";
  ctx.fillText("Estimated range at 100% charge", 44, 214);

  ctx.fillStyle = "#e8f5ec";
  ctx.font = "30px monospace";
  ctx.fillText("Odometer: 74,500 km", 44, 282);
  ctx.fillText("Battery: 62 kWh", 44, 326);
  ctx.fillText("Outside: 26 C", 44, 366 - 8);

  // simple battery glyph
  ctx.strokeStyle = "#39ff88";
  ctx.lineWidth = 4;
  ctx.strokeRect(520, 120, 220, 110);
  ctx.fillStyle = "#39ff88";
  ctx.fillRect(740, 156, 14, 38);
  ctx.fillRect(530, 130, 200, 90);

  const dataUrl = canvas.toDataURL("image/png");
  return { dataUrl, base64: dataUrl.split(",")[1] || "", mimeType: "image/png" };
}
