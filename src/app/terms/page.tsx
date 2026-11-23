import Link from "next/link";

export const metadata = {
  title: "이용약관 및 면책고지 — 부동산 매매진단",
};

export default function TermsPage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md space-y-6 text-sm leading-relaxed text-slate-700">
        <div>
          <Link href="/" className="text-xs text-slate-400 hover:underline">
            ← 돌아가기
          </Link>
          <h1 className="mt-2 text-xl font-bold text-[#10182c]">이용약관 및 면책고지</h1>
        </div>

        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">1. 서비스 성격</h2>
          <p>
            부동산 매매진단은 사용자가 입력한 정보를 바탕으로 예상 주택 매매·전세 거래 가능 범위와
            대출 한도를 계산해 보여주는 <strong>단순 참고용 계산기</strong>입니다. 대출 상품을
            판매·중개·알선하거나 금융·세무 자문을 제공하지 않으며, 계산 결과는 공개된 규정을
            적용한 추정치일 뿐 특정 금융상품이나 거래를 권유하는 것이 아닙니다.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">2. 법적 효력 없음</h2>
          <p>
            이 서비스가 제공하는 모든 수치(매수 가능 가격대, 대출 한도, 취득세, 중개수수료,
            이사비·기타비용 등)는 <strong>법적 효력이 없는 참고용 추정치</strong>입니다. 실제
            대출 가능 금액은 금융기관의 개별 심사 결과에 따라 달라지며, 실제 세금·비용은
            신고·계약 시점의 법령과 개별 사정에 따라 달라질 수 있습니다. 이 결과만으로 주택
            매수, 대출 신청, 계약 등 중요한 의사결정을 내리지 마시고, 실제 신청·계약 전에는
            반드시 금융기관, 공인중개사, 세무서·지방자치단체 등 관계기관의 안내를 통해
            직접 확인하시기 바랍니다.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">3. 데이터 기준 및 한계</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              취득세율, LTV, DSR 비율은 법제처 국가법령정보 Open API로 직접 확인한 현행 법령
              (지방세법, 은행업감독규정)을 기준으로 합니다. 다만 법령은 수시로 개정되며, 저희가
              확인한 시점 이후의 개정 사항이 반영되지 않았을 수 있습니다.
            </li>
            <li>
              스트레스 DSR 가산금리, 규제지역 지정 현황은 금융위원회·국토교통부의 보도자료 및
              언론 보도를 기반으로 하며, 공식 고시 원문을 구조화된 형태로 확인하지 못해 최신
              정보와 차이가 있을 수 있습니다. 규제지역은 시/군/구 단위까지만 반영하며, 동 단위
              세부 지정 여부는 반영되지 않습니다.
            </li>
            <li>
              중개수수료는 공인중개사법 시행규칙상 상한요율을 기준으로 계산하며, 실제
              수수료는 중개사와의 협의에 따라 더 낮을 수 있습니다. 이사비, 법무사 보수,
              국민주택채권 등 기타비용은 공식 수치가 아닌 보수적인 추정값입니다.
            </li>
            <li>
              디딤돌대출, 신생아특례대출 등 정책대출 추천은 소득·자산 등 상세 요건을 완전히
              반영하지 않은 단순 추정이며, 실제 대상 여부는 해당 기관(주택도시기금 등)에서
              확인해야 합니다.
            </li>
            <li>
              생애최초 주택구입자 LTV(80%, 최대 6억원)는 은행업감독규정 별표6을, 취득세 감면
              (최대 200만원, 소형주택·인구감소지역 300만원)은 지방세특례제한법 제36조의3을
              법제처 Open API로 확인한 조문 그대로 반영했습니다. 다만 전용면적·주택유형·
              인구감소지역 여부는 입력받지 않아 일반적인 경우(200만원 공제)를 기본으로
              계산하며, 은행에 따라 LTV를 조문상 상한보다 낮게 적용할 수 있습니다.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">4. 개인정보</h2>
          <p>
            이 서비스는 입력하신 정보(자산, 소득, 지역 등)를 서버에 저장하거나 외부로
            전송하지 않습니다. 모든 계산은 사용자의 브라우저 안에서만 이루어지며, 페이지를
            새로고침하거나 닫으면 입력한 정보는 사라집니다.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">5. 책임의 한계</h2>
          <p>
            부동산 매매진단은 계산 결과의 정확성·완전성·최신성을 보장하지 않으며, 이 서비스의
            계산 결과를 근거로 한 어떠한 결정이나 그로 인해 발생한 손해에 대해서도 책임을
            지지 않습니다. 본 서비스를 이용함으로써 위 내용에 동의하는 것으로 간주합니다.
          </p>
        </section>

        <p className="text-xs text-slate-400">최종 업데이트: 2026-11-19</p>
      </main>
    </div>
  );
}
