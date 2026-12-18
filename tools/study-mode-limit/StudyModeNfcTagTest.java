package com.sudhanshu.mathsbj;

public final class StudyModeNfcTagTest {
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    public static void main(String[] args) {
        check("04AABB".equals(StudyModeNfcTag.bytesToHex(new byte[]{0x04, (byte) 0xAA, (byte) 0xBB})), "bytesToHex mismatch");
        check("04AABB".equals(StudyModeNfcTag.normalizeUidHex("04:aa-bb")), "normalizeUidHex mismatch");
        check("".equals(StudyModeNfcTag.normalizeUidHex("zz")), "invalid hex rejected");
        check("".equals(StudyModeNfcTag.normalizeUidHex("abc")), "odd-length hex rejected");

        String salt1 = StudyModeNfcTag.generateSaltHex();
        String salt2 = StudyModeNfcTag.generateSaltHex();
        check(salt1.length() == 32 && !salt1.equals(salt2), "random salt must be 16 bytes hex and unique");

        String hash = StudyModeNfcTag.hashUid(salt1, "04:AA:BB:CC");
        check(hash.length() == 64, "SHA-256 hex must be 64 chars");
        check(hash.equals(StudyModeNfcTag.hashUid(salt1, "04AABBCC")), "normalized UID hashes must match");
        check(!hash.equals(StudyModeNfcTag.hashUid(salt2, "04AABBCC")), "different salts must differ");

        check(StudyModeNfcTag.matches("registered", salt1, hash, "04:aa:bb:cc"), "registered match");
        check(!StudyModeNfcTag.matches("registered", salt1, hash, "04:aa:bb:cd"), "registered mismatch");
        check(!StudyModeNfcTag.matches("registered", "", "", "04:aa:bb:cc"), "registered requires saved tag");
        check(StudyModeNfcTag.matches("any", "", "", "04:aa:bb:cd"), "any accepts valid UID");
        check(!StudyModeNfcTag.matches("any", "", "", ""), "any rejects empty UID");

        check(StudyModeNfcTag.maskHash(hash).startsWith("•••• "), "mask prefix");
        check(StudyModeNfcTag.maskHash(hash).length() == 9, "mask length");
        check(StudyModeNfcTag.constantTimeEquals("abcd", "abcd"), "ct equals true");
        check(!StudyModeNfcTag.constantTimeEquals("abcd", "abce"), "ct equals false");
        check(!StudyModeNfcTag.constantTimeEquals("abcd", "abc"), "ct equals length mismatch");

        System.out.println("StudyModeNfcTagTest passed");
    }
}
