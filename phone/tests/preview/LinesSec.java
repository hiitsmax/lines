/* SPDX-License-Identifier: MIT */
/** Host stand-in: the real LinesSec needs the phone's memory view. */
final class LinesSec {
    static volatile int pp30 = Integer.getInteger("pp30", 7);
    static String run() {
        return "sec host";
    }
}
