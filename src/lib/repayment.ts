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

export type RepaymentScheduleRow = {
  /** 1부터 시작하는 회차(거치기간 포함 전체 기간 기준). */
  month: number;
  principalWon: number;
  interestWon: number;
  paymentWon: number;
  /** 이 회차 상환 후 남은 대출잔액. */
  balanceWon: number;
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

/**
 * 회차별(1개월 단위) 원금/이자/상환액/잔액 스케줄을 전부 계산합니다. computeRepaymentSummary는
 * 이 스케줄을 집계해서 만들기 때문에, 요약 수치와 상환 스케줄 표가 서로 어긋날 일이 없습니다.
 */
export function computeRepaymentSchedule(input: RepaymentInput): RepaymentScheduleRow[] {
  const loan = Math.max(0, input.loanWon);
  const r = monthlyRateOf(input.annualRatePercent);
  const totalMonths = Math.max(1, Math.round(input.years * 12));
  const rows: RepaymentScheduleRow[] = [];

  if (input.method === "bullet") {
    let balance = loan;
    for (let m = 1; m <= totalMonths; m++) {
      const interestWon = balance * r;
      const isLast = m === totalMonths;
      const principalWon = isLast ? balance : 0;
      balance = isLast ? 0 : balance;
      rows.push({ month: m, principalWon, interestWon, paymentWon: principalWon + interestWon, balanceWon: balance });
    }
    return rows;
  }

  const graceMonths = Math.max(0, Math.min(totalMonths - 1, Math.round(input.graceYears * 12)));
  const amortMonths = totalMonths - graceMonths;
  let balance = loan;

  for (let m = 1; m <= graceMonths; m++) {
    const interestWon = balance * r;
    rows.push({ month: m, principalWon: 0, interestWon, paymentWon: interestWon, balanceWon: balance });
  }

  if (input.method === "equalPI") {
    const factor =
      r === 0 ? 1 / amortMonths : (r * Math.pow(1 + r, amortMonths)) / (Math.pow(1 + r, amortMonths) - 1);
    const payment = balance * factor;
    for (let k = 1; k <= amortMonths; k++) {
      const interestWon = balance * r;
      const principalWon = k === amortMonths ? balance : payment - interestWon;
      balance = Math.max(0, balance - principalWon);
      rows.push({
        month: graceMonths + k,
        principalWon,
        interestWon,
        paymentWon: principalWon + interestWon,
        balanceWon: balance,
      });
    }
    return rows;
  }

  if (input.method === "equalPrincipal") {
    const principalPerMonth = loan / amortMonths;
    for (let k = 1; k <= amortMonths; k++) {
      const interestWon = balance * r;
      const principalWon = k === amortMonths ? balance : principalPerMonth;
      balance = Math.max(0, balance - principalWon);
      rows.push({
        month: graceMonths + k,
        principalWon,
        interestWon,
        paymentWon: principalWon + interestWon,
        balanceWon: balance,
      });
    }
    return rows;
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

  let monthCounter = 0;
  for (let k = 0; k < totalYears; k++) {
    const monthsInYear = k === totalYears - 1 && remainderMonths > 0 ? remainderMonths : 12;
    const yearPaymentWon = firstYearMonthlyPaymentWon * Math.pow(1 + g, k);
    for (let m = 1; m <= monthsInYear; m++) {
      monthCounter++;
      const interestWon = balance * r;
      const isLast = monthCounter === amortMonths;
      const principalWon = isLast ? balance : yearPaymentWon - interestWon;
      balance = Math.max(0, balance - principalWon);
      rows.push({
        month: graceMonths + monthCounter,
        principalWon,
        interestWon,
        paymentWon: principalWon + interestWon,
        balanceWon: balance,
      });
    }
  }
  return rows;
}

export function computeRepaymentSummary(input: RepaymentInput): RepaymentSummary {
  const totalMonths = Math.max(1, Math.round(input.years * 12));
  const graceMonths =
    input.method === "bullet" ? 0 : Math.max(0, Math.min(totalMonths - 1, Math.round(input.graceYears * 12)));

  const schedule = computeRepaymentSchedule(input);
  const graceRows = schedule.slice(0, graceMonths);
  const amortRows = schedule.slice(graceMonths);

  const totalInterestWon = schedule.reduce((sum, row) => sum + row.interestWon, 0);
  const totalPaymentWon = schedule.reduce((sum, row) => sum + row.paymentWon, 0);
  const amortPaymentSum = amortRows.reduce((sum, row) => sum + row.paymentWon, 0);

  return {
    graceMonths,
    graceMonthlyPaymentWon: graceRows.length > 0 ? graceRows[0].paymentWon : 0,
    firstMonthPaymentWon: amortRows.length > 0 ? amortRows[0].paymentWon : 0,
    lastMonthPaymentWon: amortRows.length > 0 ? amortRows[amortRows.length - 1].paymentWon : 0,
    averageMonthlyPaymentWon: amortRows.length > 0 ? amortPaymentSum / amortRows.length : 0,
    totalInterestWon,
    totalPaymentWon,
  };
}
