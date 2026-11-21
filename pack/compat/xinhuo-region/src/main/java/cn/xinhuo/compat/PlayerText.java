package cn.xinhuo.compat;

/** Keeps legacy direct prompts inside the four-colour player-text convention. */
public final class PlayerText {
    private PlayerText() {}

    public static String prefix(String text) {
        if (text == null || text.isEmpty() || text.charAt(0) == '§') return text;
        return "§7[低语] " + text;
    }
}
