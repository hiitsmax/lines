package javax.microedition.rms;
/** Host stand-in: an in-memory store (one per name), enough for LinesSettings and LinesNet. */
public class RecordStore {
    static final java.util.Map<String, RecordStore> ALL = new java.util.HashMap<>();
    final java.util.List<byte[]> recs = new java.util.ArrayList<>();
    public static RecordStore openRecordStore(String name, boolean create) throws Exception {
        RecordStore r = ALL.get(name);
        if (r == null) { if (!create) throw new Exception("no store " + name); ALL.put(name, r = new RecordStore()); }
        return r;
    }
    public int getNumRecords() { return recs.size(); }
    public byte[] getRecord(int id) { return recs.get(id - 1).clone(); }
    public int addRecord(byte[] b, int o, int n) { recs.add(java.util.Arrays.copyOfRange(b, o, o + n)); return recs.size(); }
    public void setRecord(int id, byte[] b, int o, int n) { recs.set(id - 1, java.util.Arrays.copyOfRange(b, o, o + n)); }
    public void closeRecordStore() { }
}
