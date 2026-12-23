export const PLAY_URL = "https://play.google.com/store/apps/details?id=com.jakehomeloan.naechimban";

/**
 * 어디서 들어와 설치했는지 Play Console 획득 보고서(UTM)로 보려고 붙이는 링크.
 * 앱 안(업데이트 안내 등)에서는 쓰지 않는다 — 이미 설치한 사람이라 유입 집계를 흐린다.
 */
export const playUrlFrom = (source: string, campaign: string) =>
  `${PLAY_URL}&referrer=${encodeURIComponent(`utm_source=${source}&utm_medium=link&utm_campaign=${campaign}`)}`;
