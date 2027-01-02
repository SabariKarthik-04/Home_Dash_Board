import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Adds the code to the packed resources and signs the result. Arguments: resources, dex, key, password file, output. */
public class Pack {
    @SuppressWarnings("deprecation")
    public static void main(String[] a) throws Exception {
        File unsigned = new File(a[4] + ".unsigned");
        try (ZipInputStream in = new ZipInputStream(new FileInputStream(a[0])); ZipOutputStream out = new ZipOutputStream(new FileOutputStream(unsigned))) {
            for (ZipEntry e; (e = in.getNextEntry()) != null; ) add(out, e.getName(), in.readAllBytes());
            add(out, "classes.dex", java.nio.file.Files.readAllBytes(new File(a[1]).toPath()));
        }
        char[] password = java.nio.file.Files.readString(new File(a[3]).toPath()).trim().toCharArray();
        KeyStore keys = KeyStore.getInstance("PKCS12");
        try (FileInputStream in = new FileInputStream(a[2])) { keys.load(in, password); }
        var signer = new ApkSigner.SignerConfig.Builder("home", (PrivateKey) keys.getKey("home", password), List.of((X509Certificate) keys.getCertificate("home"))).build();
        File out = new File(a[4]);
        new ApkSigner.Builder(List.of(signer)).setInputApk(unsigned).setOutputApk(out).setMinSdkVersion(24).build().sign();
        unsigned.delete();
        var check = new ApkVerifier.Builder(out).build().verify();
        if (!check.isVerified()) throw new IllegalStateException("The signature is wrong: " + check.getErrors());
    }
    /** Android needs resources.arsc uncompressed. */
    static void add(ZipOutputStream out, String name, byte[] data) throws Exception {
        ZipEntry e = new ZipEntry(name);
        e.setTime(315_532_800_000L + 86_400_000L);
        if (name.equals("resources.arsc")) {
            var crc = new java.util.zip.CRC32();
            crc.update(data);
            e.setMethod(ZipEntry.STORED);
            e.setSize(data.length);
            e.setCrc(crc.getValue());
        }
        out.putNextEntry(e);
        out.write(data);
        out.closeEntry();
    }
}
