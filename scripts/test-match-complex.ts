import { aggregateByComplex } from "../src/lib/rtms/aggregate";
import { normalizeItem, parseRtmsItems } from "../src/lib/rtms/parseXml";
import { matchComplexesToBuildings, matchRate, AddressBuildingRecord } from "../src/lib/geo/matchComplex";

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`[OK] ${name}`);
  } else {
    failures += 1;
    console.error(`[FAIL] ${name}${detail ? " -> " + detail : ""}`);
  }
}

function makeItem(fields: Partial<Record<string, string>>): string {
  const defaults: Record<string, string> = {
    aptNm: "",
    aptSeq: "",
    umdNm: "",
    jibun: "",
    excluUseAr: "84",
    buildYear: "2010",
    dealYear: "2026",
    dealMonth: "9",
    dealDay: "1",
    dealAmount: "100,000",
    floor: "5",
    dealingGbn: "중개거래",
    cdealType: "",
    cdealDay: "",
  };
  const merged = { ...defaults, ...fields };
  return `<item>${Object.entries(merged)
    .map(([k, v]) => `<${k}>${v}</${k}>`)
    .join("")}</item>`;
}

const xml = `<items>
  ${makeItem({ aptNm: "래미안강남", aptSeq: "1111", umdNm: "역삼동" })}
  ${makeItem({ aptNm: "타워팰리스", aptSeq: "2222", umdNm: "도곡동" })}
  ${makeItem({ aptNm: "매칭안되는단지", aptSeq: "3333", umdNm: "논현동" })}
</items>`;

const items = parseRtmsItems(xml).map(normalizeItem);
const summaries = aggregateByComplex(items);

// 위치정보요약DB 쪽은 건물명에 공백이 들어있는 경우가 흔해서(예: "래미안 강남") 일부러 공백을 넣어 테스트.
const buildings: AddressBuildingRecord[] = [
  { umdNm: "역삼동", buildingNm: "래미안 강남", location: { lat: 37.5, lng: 127.03 } },
  { umdNm: "도곡동", buildingNm: "타워팰리스", location: { lat: 37.49, lng: 127.05 } },
  // "매칭안되는단지"에 대응하는 레코드는 의도적으로 넣지 않음 -> null 매칭 확인용
];

const results = matchComplexesToBuildings(summaries, buildings);

const raemian = results.find((r) => r.complex.aptNm === "래미안강남");
check(
  "공백이 있어도(래미안 강남 vs 래미안강남) 정규화 후 매칭됨",
  raemian?.building?.location.lat === 37.5,
  JSON.stringify(raemian?.building)
);

const tower = results.find((r) => r.complex.aptNm === "타워팰리스");
check("타워팰리스 정상 매칭", tower?.building?.location.lng === 127.05, JSON.stringify(tower?.building));

const unmatched = results.find((r) => r.complex.aptNm === "매칭안되는단지");
check("대응 레코드 없는 단지는 null로 남음(거짓 매칭 없음)", unmatched?.building === null);

const rate = matchRate(results);
check("매칭률 계산: 3건 중 2건 매칭 = 2/3", rate.matched === 2 && rate.total === 3, JSON.stringify(rate));

console.log(`\n총 실패 ${failures}개`);
if (failures > 0) process.exit(1);
