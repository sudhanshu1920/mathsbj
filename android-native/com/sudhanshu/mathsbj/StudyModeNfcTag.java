package com.sudhanshu.mathsbj;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Locale;

/**
 * Pure-Java helper for NFC tag UID hashing and comparison.
 * Only the tag UID bytes (from Tag.getId()) are processed locally with a random salt and SHA-256.
 * No card payload, NDEF message, or payment data is ever accepted or stored.
 */
public final class StudyModeNfcTag {
    public static final String TAG_MODE_REGISTERED = "registered";
    public static final String TAG_MODE_ANY = "any";

    private static final char[] HEX = "0123456789ABCDEF".toCharArray();
    private static final SecureRandom RANDOM = new SecureRandom();

    private StudyModeNfcTag() {}

    public static boolean isValidTagMode(String mode) {
        return TAG_MODE_REGISTERED.equals(mode) || TAG_MODE_ANY.equals(mode);
    }

    public static String sanitizeTagMode(String mode) {
        return isValidTagMode(mode) ? mode : TAG_MODE_REGISTERED;
    }

    public static String bytesToHex(byte[] bytes) {
        if (bytes == null || bytes.length == 0) return "";
        char[] out = new char[bytes.length * 2];
        for (int i = 0; i < bytes.length; i++) {
            int value = bytes[i] & 0xFF;
            out[i * 2] = HEX[value >>> 4];
            out[i * 2 + 1] = HEX[value & 0x0F];
        }
        return new String(out);
    }

    public static String generateSaltHex() {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        return bytesToHex(salt).toLowerCase(Locale.ROOT);
    }

    public static String normalizeUidHex(String uidHex) {
        if (uidHex == null) return "";
        String cleaned = uidHex.trim().replace(":", "").replace("-", "").replace(" ", "");
        if (cleaned.isEmpty() || (cleaned.length() % 2) != 0) return "";
        for (int i = 0; i < cleaned.length(); i++) {
            char c = cleaned.charAt(i);
            boolean hex = (c >= '0' && c <= '9')
                || (c >= 'a' && c <= 'f')
                || (c >= 'A' && c <= 'F');
            if (!hex) return "";
        }
        return cleaned.toUpperCase(Locale.ROOT);
    }

    public static String hashUid(String saltHex, String uidHex) {
        String normalizedUid = normalizeUidHex(uidHex);
        if (saltHex == null || saltHex.isEmpty() || normalizedUid.isEmpty()) return "";
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest((saltHex + ":" + normalizedUid).getBytes(StandardCharsets.UTF_8));
            return bytesToHex(hash).toLowerCase(Locale.ROOT);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 unavailable on this runtime.", error);
        }
    }

    public static boolean constantTimeEquals(String left, String right) {
        if (left == null || right == null) return false;
        int maxLen = Math.max(left.length(), right.length());
        int diff = left.length() ^ right.length();
        for (int i = 0; i < maxLen; i++) {
            char a = i < left.length() ? left.charAt(i) : 0;
            char b = i < right.length() ? right.charAt(i) : 0;
            diff |= (a ^ b);
        }
        return diff == 0;
    }

    public static boolean matches(String mode, String savedSalt, String savedHash, String candidateUidHex) {
        String normalizedUid = normalizeUidHex(candidateUidHex);
        if (normalizedUid.isEmpty()) return false;
        String safeMode = sanitizeTagMode(mode);
        if (TAG_MODE_ANY.equals(safeMode)) return true;
        if (savedSalt == null || savedSalt.isEmpty() || savedHash == null || savedHash.isEmpty()) {
            return false;
        }
        String candidateHash = hashUid(savedSalt, normalizedUid);
        return !candidateHash.isEmpty() && constantTimeEquals(savedHash, candidateHash);
    }

    public static String maskHash(String hash) {
        if (hash == null || hash.length() < 4) return "";
        String tail = hash.substring(hash.length() - 4).toUpperCase(Locale.ROOT);
        return "•••• " + tail;
    }
}
