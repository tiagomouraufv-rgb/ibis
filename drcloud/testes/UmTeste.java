import org.junit.runner.JUnitCore;
import org.junit.runner.Request;
import org.junit.runner.Result;

/** Roda só os testes citados: "classe#método". Serve para dividir a demora entre vários processos. */
public class UmTeste {
    public static void main(String[] a) throws Exception {
        int falhas = 0;
        for (String x : a) {
            String[] p = x.split("#");
            Result r = new JUnitCore().run(Request.method(Class.forName(p[0]), p[1]));
            System.out.println((r.wasSuccessful() ? "ok      " : "FALHOU  ") + p[1] + " " + r.getRunTime() + " ms" + (r.wasSuccessful() ? "" : "\n" + r.getFailures()+ "\n" + r.getFailures().get(0).getTrace()));
            if (!r.wasSuccessful()) falhas++;
        }
        System.exit(falhas);
    }
}
