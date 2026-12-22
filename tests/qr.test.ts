import { describe, expect, it } from "vitest";
import { parseAtQr } from "@/server/extraction/qr";

// Exemplos oficiais (docs/pesquisa.md, secção 1).
const FS = "A:123456789*B:999999990*C:PT*D:FS*E:N*F:20190812*G:FS CDVF/12345*H:CDF7T5HD-12345*I1:PT*I7:0.65*I8:0.15*N:0.15*O:0.80*Q:YhGV*R:9999*S:NU;0.80";
const FT = "A:123456789*B:999999990*C:PT*D:FT*E:N*F:20191231*G:FT AB2019/0035*H:CSDF7T5H-0035*I1:PT*I2:12000.00*I3:15000.00*I4:900.00*I5:50000.00*I6:6500.00*I7:80000.00*I8:18400.00*J1:PT-AC*J2:10000.00*J3:25000.56*J4:1000.02*J5:75000.00*J6:6750.00*J7:100000.00*J8:18000.00*K1:PT-MA*K2:5000.00*K3:12500.00*K4:625.00*K5:25000.00*K6:3000.00*K7:40000.00*K8:8800.00*L:100.00*M:25.00*N:64000.02*O:513600.58*P:100.00*Q:kLp0*R:9999*S:TB;PT00000000000000000000000;513500.58";

describe("QR da AT", () => {
  it("lê a fatura simplificada oficial", () => {
    expect(parseAtQr(FS)).toMatchObject({
      supplierNif: "123456789", buyerNif: "999999990", docType: "FS", appDocType: "FS", cancelled: false, date: "2019-08-12",
      number: "FS CDVF/12345", atcud: "CDF7T5HD-12345", netCents: 65, vatCents: 15, totalCents: 80, warnings: [], raw: FS,
    });
  });
  it("lê a fatura com três espaços fiscais", () => {
    const qr = parseAtQr(FT)!;
    expect(qr).toMatchObject({ docType: "FT", date: "2019-12-31", number: "FT AB2019/0035", totalCents: 51_360_058, vatCents: 6_400_002, netCents: 44_960_056 });
    expect(qr.fields.K8).toBe("8800.00");
  });
  it("tolera espaços depois dos dois pontos", () => {
    expect(parseAtQr(FS.replace(/:/g, ": "))).toMatchObject({ supplierNif: "123456789", totalCents: 80, number: "FS CDVF/12345" });
  });
  it("avisa em documentos que não são faturas e em anulados", () => {
    const gt = parseAtQr(FS.replace("D:FS", "D:GT"))!;
    expect(gt.appDocType).toBeNull();
    expect(gt.warnings[0]).toContain("GT");
    expect(parseAtQr(FS.replace("E:N", "E:A"))!.cancelled).toBe(true);
  });
  it.each([
    "https://exemplo.pt", "", "A:123*O:1.00", FS.replace("F:20190812", "F:20190231"), FS.replace("O:0.80", "O:abc"),
    FS.replace("*G:FS CDVF/12345", ""), `${FS}*A:123456789`,
  ])("devolve null para %j", (text) => expect(parseAtQr(text)).toBeNull());
});

it("recusa caracteres de controlo, que a base de dados não aceita", () => {
  const ok = "A:123456789*B:999999990*C:PT*D:FS*E:N*F:20190812*G:FS CDVF/12345*H:CDF7T5HD-12345*I1:PT*I7:0.65*I8:0.15*N:0.15*O:0.80*Q:YhGV*R:9999";
  expect(parseAtQr(ok)).not.toBeNull();
  expect(parseAtQr(ok.replace("CDVF", "CD\u0000F"))).toBeNull();
});
