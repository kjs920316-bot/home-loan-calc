export type RepaymentMethod = "equalPI" | "equalPrincipal" | "graduated" | "bullet";

export const REPAYMENT_METHOD_LABEL: Record<RepaymentMethod, string> = {
  equalPI: "원리금균등분할상환",
  equalPrincipal: "원금균등분할상환",
  graduated: "체증식분할상환",
  bullet: "만기일시상환",
};

/**
 * 체증식 분할상환은 "해마다 상환액이 몇 %씩 늘어나는지"를 차주가 은행과 개별 협의하는
 * 방식이라 공식적으로 고정된 비율이 없습니다. 이 앱은 사용자에게 별도로 물어보지 않고
 * 보수적인 가정값(연 3%)을 적용합니다 — 실제 상품은 이 비율과 다를 수 있어요.
 */
export const GRADUATED_ANNUAL_GROWTH_RATE_PERCENT = 3;

export type RepaymentInput = {
  loanWon: number;
  annualRatePercent: number;
  years: number;
  /** 거치기간(년). 원금 상환 없이 이자만 내는 기간. method가 "bullet"이면 무시됩니다(전체 기간이 이미 이자만이라). */
  graceYears: number;
  method: RepaymentMethod;
};

export type RepaymentSummary = {
  graceMonths: number;
  /** 거치기간 중 월 상환액(이자만). 거치기간이 없으면 0. */
  graceMonthlyPaymentWon: number;
  /** 원금 상환이 시작된 첫 달의 월 상환액 (bullet은 거치기간 개념이 없어 이자만 납부하는 달의 금액). */
  firstMonthPaymentWon: number;
  /** 원금 상환 마지막 달의 월 상환액 (equalPI/bullet은 firstMonthPaymentWon과 동일). */
  lastMonthPaymentWon: number;
  /** 원금 상환 기간 평균 월 상환액. */
  averageMonthlyPaymentWon: number;
  totalInterestWon: number;
  /** 원금 + 이자 총합. */
  totalPaymentWon: number;
};

function monthlyRateOf(annualRatePercent: number): number {
  return annualRatePercent / 100 / 12;
}

export function computeRepaymentSummary(input: RepaymentInput): RepaymentSummary {
  const loan = Math.max(0, input.loanWon);
  const r = monthlyRateOf(input.annualRatePercent);
  const totalMonths = Math.max(1, Math.round(input.years * 12));

  if (input.method === "bullet") {
    const monthly = loan * r;
    const totalInterestWon = monthly * totalMonths;
    return {
      graceMonths: 0,
      graceMonthlyPaymentWon: 0,
      firstMonthPaymentWon: monthly,
      lastMonthPaymentWon: monthly,
      averageMonthlyPaymentWon: monthly,
      totalInterestWon,
      totalPaymentWon: totalInterestWon + loan,
    };
  }

  const graceMonths = Math.max(0, Math.min(totalMonths - 1, Math.round(input.graceYears * 12)));
  const amortMonths = totalMonths - graceMonths;
  const graceMonthlyPaymentWon = graceMonths > 0 ? loan * r : 0;
  const graceInterestWon = graceMonthlyPaymentWon * graceMonths;

  if (amortMonths <= 0) {
    // 거치기간이 전체 대출기간과 같거나 더 긴 극단적인 입력 — 전체를 이자만 내는 것으로 처리.
    const monthly = loan * r;
    const totalInterestWon = monthly * totalMonths;
    return {
      graceMonths: totalMonths,
      graceMonthlyPaymentWon: monthly,
      firstMonthPaymentWon: monthly,
      lastMonthPaymentWon: monthly,
      averageMonthlyPaymentWon: monthly,
      totalInterestWon,
      totalPaymentWon: totalInterestWon + loan,
    };
  }

  if (input.method === "equalPI") {
    const factor =
      r === 0
        ? 1 / amortMonths
        : (r * Math.pow(1 + r, amortMonths)) / (Math.pow(1 + r, amortMonths) - 1);
    const monthly = loan * factor;
    const totalPaymentAfterGrace = monthly * amortMonths;
    const amortInterestWon = totalPaymentAfterGrace - loan;
    return {
      graceMonths,
      graceMonthlyPaymentWon,
      firstMonthPaymentWon: monthly,
      lastMonthPaymentWon: monthly,
      averageMonthlyPaymentWon: monthly,
      totalInterestWon: amortInterestWon + graceInterestWon,
      totalPaymentWon: totalPaymentAfterGrace + graceInterestWon,
    };
  }

  if (input.method === "equalPrincipal") {
    const principalPerMonth = loan / amortMonths;
    const firstMonthPaymentWon = principalPerMonth + loan * r;
    const lastMonthPaymentWon = principalPerMonth + principalPerMonth * r;
    // 월 k(1-base)의 이자 = principalPerMonth * r * (amortMonths - k + 1)이므로
    // 전체 이자 합 = principalPerMonth * r * (amortMonths*(amortMonths+1)/2)
    const amortInterestWon = principalPerMonth * r * ((amortMonths * (amortMonths + 1)) / 2);
    const totalPaymentAfterGrace = loan + amortInterestWon;
    return {
      graceMonths,
      graceMonthlyPaymentWon,
      firstMonthPaymentWon,
      lastMonthPaymentWon,
      averageMonthlyPaymentWon: totalPaymentAfterGrace / amortMonths,
      totalInterestWon: amortInterestWon + graceInterestWon,
      totalPaymentWon: totalPaymentAfterGrace + graceInterestWon,
    };
  }

  // graduated(체증식): 해마다 GRADUATED_ANNUAL_GROWTH_RATE_PERCENT%씩 월 상환액이 늘어난다고
  // 가정하고, 그 현재가치 합이 대출원금과 같아지는 첫 해 월 상환액(P1)을 역산합니다.
  const g = GRADUATED_ANNUAL_GROWTH_RATE_PERCENT / 100;
  const fullYears = Math.floor(amortMonths / 12);
  const remainderMonths = amortMonths - fullYears * 12;
  const totalYears = fullYears + (remainderMonths > 0 ? 1 : 0);

  let presentValueFactor = 0;
  for (let k = 0; k < totalYears; k++) {
    const monthsInYear = k === totalYears - 1 && remainderMonths > 0 ? remainderMonths : 12;
    let yearDiscount = 0;
    for (let m = 1; m <= monthsInYear; m++) {
      yearDiscount += r === 0 ? 1 : Math.pow(1 + r, -(12 * k + m));
    }
    presentValueFactor += Math.pow(1 + g, k) * yearDiscount;
  }

  const firstYearMonthlyPaymentWon = presentValueFactor > 0 ? loan / presentValueFactor : 0;
  const lastMonthPaymentWon = firstYearMonthlyPaymentWon * Math.pow(1 + g, totalYears - 1);

  let totalPaymentAfterGrace = 0;
  for (let k = 0; k < totalYears; k++) {
    const monthsInYear = k === totalYears - 1 && remainderMonths > 0 ? remainderMonths : 12;
    totalPaymentAfterGrace += firstYearMonthlyPaymentWon * Math.pow(1 + g, k) * monthsInYear;
  }
  const amortInterestWon = totalPaymentAfterGrace - loan;

  return {
    graceMonths,
    graceMonthlyPaymentWon,
    firstMonthPaymentWon: firstYearMonthlyPaymentWon,
    lastMonthPaymentWon,
    averageMonthlyPaymentWon: totalPaymentAfterGrace / amortMonths,
    totalInterestWon: amortInterestWon + graceInterestWon,
    totalPaymentWon: totalPaymentAfterGrace + graceInterestWon,
  };
}
