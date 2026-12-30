import {
  resolvePublicPlayerView,
  type PlayerPrefsInput,
  type PlayerVisibilityInput,
} from "@/lib/player-visibility";

export function publicPlayerName(
  player: PlayerVisibilityInput,
  prefs: PlayerPrefsInput | null = null,
  surface: "roster" | "event" = "roster",
) {
  const view = resolvePublicPlayerView(player, prefs);
  return surface === "event" ? view.matchLabel : view.displayLabel;
}
