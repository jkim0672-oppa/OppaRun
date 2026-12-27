// [블록정리 2026-12-26] 저장 블록 (index.html 과 같은 폴더에 있어야 함)
class RunningStorage {
constructor() {
this.HISTORY_KEY = 'oppaRunHistory';
this.PROFILE_KEY = 'oppaRunProfile';
this.LANG_KEY = 'oppaRunLang';
this.TEMP_SESSION_KEY = 'oppaRunTempSession';
this.MAP_THEME_KEY = 'oppaRunMapTheme';
this.UNIT_KEY = 'oppaRunUnit';
this.GENDER_KEY = 'oppaRunGender';
this.AUTO_PAUSE_KEY = 'oppaRunAutoPause';
this.PRECISION_LOG_ENABLED_KEY = 'oppaRunPrecisionLogEnabled'; // [추가] 정밀 로그 기록 on/off
this.LEAN_ANGLE_ENABLED_KEY = 'oppaRunLeanAngleEnabled'; // [신규] 가슴 착용 러닝 린각도 추출 on/off (기본 OFF, 다른 스위치와 동일한 원칙)
// [추가] 캘리브레이션 완료 알림음 종류('beep'|'whistle'|'chime') / 볼륨(0~100). 기본값은 기존 동작 그대로 유지되도록 'beep'/80.
this.CALIB_SOUND_TYPE_KEY = 'oppaRunCalibSoundType';
this.CALIB_SOUND_VOLUME_KEY = 'oppaRunCalibSoundVolume';
this.ACTIVITY_MODE_KEY = 'oppaRunActivityMode';
this.ONBOARDING_DONE_KEY = 'oppaRunOnboardingDone'; // [추가] 최초 실행 온보딩(활동모드+기기위치 선택) 완료 여부
this.DEV_MODE_KEY = 'oppaRunDevMode'; // [추가] 개발자 모드(가민 분석실 등 숨김 메뉴 노출 여부)
}
saveRecord(record) {
const history = this.loadHistory();
record.powerV = 2;
history.unshift(record);
localStorage.setItem(this.HISTORY_KEY, JSON.stringify(history));
this.clearTempSession();
}
loadHistory() {
const data = localStorage.getItem(this.HISTORY_KEY);
const history = data ? JSON.parse(data) : [];
// [추가 2026-12-16] 예전(대사 파워) 기록을 새 기준(×0.25)으로 한 번만 환산. powerV=2 면 건너뜀
let changed = false;
const conv = (v, d) => typeof v === 'number' ? Math.round(v * 0.25 * d) / d : v;
history.forEach(r => {
if (!r || r.powerV === 2) return;
if (r.power != null) r.power = conv(r.power, 1);
if (r.powerWkg != null) r.powerWkg = conv(r.powerWkg, 10);
if (Array.isArray(r.splits)) r.splits.forEach(sp => { if (sp && sp.power != null) sp.power = conv(sp.power, 1); });
r.powerV = 2; changed = true;
});
if (changed) { try { localStorage.setItem(this.HISTORY_KEY, JSON.stringify(history)); } catch (e) {} }
return history;
}
deleteRecord(id) {
let history = this.loadHistory();
history = history.filter(record => record.id !== id);
localStorage.setItem(this.HISTORY_KEY, JSON.stringify(history));
}
async clearHistory() {
const lang = this.getLang();
if (await appConfirm(translations[lang].confirmClear)) {
localStorage.removeItem(this.HISTORY_KEY);
ui.updateHistoryList();
ui.updateTotalStats();
alert(translations[lang].alertCleared);
}
}
// [수정 2026-10-05] 원본: saveTempSession(data) { localStorage.setItem(this.TEMP_SESSION_KEY, JSON.stringify(data)); }
// 긴 러닝에서 정밀 로그(precisionLog)가 커져 localStorage 용량을 넘기지 않도록,
// '복구용 임시 복사본'에서만 1시간(3600줄)보다 오래된 구간을 10줄에 1줄로 줄여 저장한다.
// (실제 러닝 중 로그(state.precisionLog)와 종료 후 저장되는 로그는 그대로 풀 로그)
// 그래도 저장이 실패하면 정밀 로그를 뺀 나머지만 저장하고, 어떤 경우에도 예외를 밖으로 던지지 않는다.
saveTempSession(data) {
  try {
    let toSave = data;
    const pl = data && data.precisionLog;
    if (Array.isArray(pl) && pl.length > 3600) {
      const cut = pl.length - 3600;
      toSave = Object.assign({}, data, { precisionLog: pl.slice(0, cut).filter((_, i) => i % 10 === 0).concat(pl.slice(cut)) });
    }
    localStorage.setItem(this.TEMP_SESSION_KEY, JSON.stringify(toSave));
  } catch (e) {
    try {
      const slim = Object.assign({}, data);
      delete slim.precisionLog;
      localStorage.setItem(this.TEMP_SESSION_KEY, JSON.stringify(slim));
    } catch (e2) { console.warn('임시 세션 저장 실패(러닝은 계속):', e2); }
  }
}
loadTempSession() {
const data = localStorage.getItem(this.TEMP_SESSION_KEY);
return data ? JSON.parse(data) : null;
}
clearTempSession() { localStorage.removeItem(this.TEMP_SESSION_KEY); }
// [수정] 데이터 내보내기: 러닝 기록(history)은 "설정"이 아니므로 제외하고,
// 설정(SETTINGS) 페이지에서 실제로 조절하는 항목들만 백업 대상으로 삼는다.
// - profile: MY INFO(키/몸무게/나이/성별X는 별도/기기 위치) + STRIDE CALIBRATION 보정계수 포함
// - activityMode: RUN SETTINGS의 ACTIVITY MODE (기존엔 빠져있던 항목이라 추가함)
// [추가] localStorage에서 JSON 배열/객체를 안전하게 읽어오는 헬퍼.
// 파싱 실패(손상된 데이터 등) 시 에러를 던지는 대신 fallback을 반환해 export 자체가 죽지 않게 함.
_readRaw(key, fallback) {
try {
const v = localStorage.getItem(key);
return v ? JSON.parse(v) : fallback;
} catch (e) { return fallback; }
}
// [수정 2026-09-05] 기존엔 "설정(SETTINGS)" 항목만 백업 대상이었으나,
// 사용자 요청에 따라 앱 전체 데이터(러닝 기록/정밀 로그/가민 분석실 데이터/
// 크루 로컬 프로필)까지 하나의 백업 파일에 포함하도록 확장.
// - history: 러닝 기록 리스트 (기존엔 "설정이 아니다"라는 이유로 제외됐었음)
// - precisionLogs: 정밀 로그(초당 기록) 리스트
// - garminImports / precLogImports / pendingCalibRuns: 가민 분석실(SETTINGS>GARMIN)에서
//   가져온 FIT 기록, 비교용 지난 로그, 진행 중인 캘리브레이션 대기열
// - community: 크루 기능에 쓰이는 로컬 식별 정보(닉네임/유저ID/아바타/이메일).
//   실제 게시글·좋아요 등은 서버(Supabase)에 있으므로 여기엔 로컬 식별자만 담는다.
exportData() {
const data = {
profile: this.loadProfile(),
lang: this.getLang(),
unit: this.getUnit(),
gender: this.getGender(),
autoPause: this.getAutoPause(),
precisionLogEnabled: this.getPrecisionLogEnabled(),
leanAngleEnabled: this.getLeanAngleEnabled(),
mapTheme: this.getMapTheme(),
activityMode: this.getActivityMode(),
calibSoundType: this.getCalibSoundType(),
calibSoundVolume: this.getCalibSoundVolume(),
devMode: this.getDevMode(),
history: this.loadHistory(),
precisionLogs: this.loadPrecisionLogs(),
garminImports: bigStore.get('oppaRunGarminImports', []), // [수정 2026-10-05] 원본: this._readRaw('oppaRunGarminImports', [])
precLogImports: bigStore.get('oppaRunPrecLogImports', []), // [수정 2026-10-05] 원본: this._readRaw('oppaRunPrecLogImports', [])
pendingCalibRuns: this._readRaw('oppaRunPendingCalibRuns', []),
treadmillScale: Treadmill.getScale(), // [TMILL] 학습된 러닝머신 보폭 보정값
treadmillCalibLog: Treadmill.getCalibLog(), // [추가 2026-11-12] 러닝머신 보정 로그
community: {
nickname: localStorage.getItem('jennyRunNickname') || '',
userId: localStorage.getItem('jennyRunUserId') || '',
avatarUrl: localStorage.getItem('jennyRunAvatarUrl') || '',
avatarPos: localStorage.getItem('jennyRunAvatarPos') || '',
email: localStorage.getItem('jennyRunEmail') || ''
},
exportedAt: new Date().toISOString(),
version: 3
};
const jsonStr = JSON.stringify(data, null, 2);
const dateStr = new Date().toISOString().slice(0,10);
const fileName = 'jrun-full-backup-' + dateStr + '.json';
saveTextFileNative(jsonStr, fileName, 'application/json;charset=utf-8', storage.getLang() === 'ko');
}
// [추가] 정밀 비교용 초당 로그를 CSV로 내보내기 (가민 워치 FIT 데이터와 대조용)
// 기존 exportData()와 동일한 AndroidDownload 브릿지를 재사용하므로
// 안드로이드 쪽 코드를 새로 추가할 필요가 없음.
// [수정] 정밀 로그: 기존엔 "가장 최근 러닝 1개"만 덮어쓰기 저장이라
// 러닝을 리셋하고 다시 뛰면 이전 로그가 사라지는 문제가 있었음.
// 러닝 기록 리스트처럼 여러 개를 쌓아두고, 각각 내보내기/삭제, 전체삭제가
// 가능하도록 리스트 구조로 변경.
getPrecisionLogsKey() { return 'oppaRunPrecisionLogs'; }
// [수정] 정밀 로그 최대 보관 개수 15개로 통일 (이전 30). 한 곳에서만 바꾸면 되도록 상수화.
getMaxPrecisionLogs() { return 15; }
// [추가] 개수 상한(30)으로 자르되, localStorage 용량이 모자라면 가장 오래된 로그부터
// 하나씩 줄여서라도 저장이 성공하게 한다 (긴 러닝 로그가 많으면 30개가 다 안 들어갈 수 있음).
// 최신 로그 1개조차 못 넣을 때만 savePrecisionLogsList()의 기존 실패 알림이 뜬다.
savePrecisionLogsCapped(list) {
let arr = list.slice(0, this.getMaxPrecisionLogs());
while (arr.length > 1) {
try {
bigStore.set(this.getPrecisionLogsKey(), arr); // [수정 2026-10-05] 원본: localStorage.setItem(this.getPrecisionLogsKey(), JSON.stringify(arr));
return true;
} catch (e) {
arr = arr.slice(0, arr.length - 1);
}
}
return this.savePrecisionLogsList(arr);
}
loadPrecisionLogs() {
try {
const arr = bigStore.get(this.getPrecisionLogsKey(), []); // [수정 2026-10-05] 원본: localStorage.getItem(...) 후 JSON.parse
// [추가] 예전에 30개까지 쌓인 로그가 있어도 상한(15개)만 보이도록 자름
return Array.isArray(arr) ? arr.slice(0, this.getMaxPrecisionLogs()) : [];
} catch (e) { return []; }
}
savePrecisionLogsList(list) {
try {
bigStore.set(this.getPrecisionLogsKey(), list); // [수정 2026-10-05] 원본: localStorage.setItem(this.getPrecisionLogsKey(), JSON.stringify(list));
return true;
} catch (e) {
console.error('정밀 로그 저장 실패:', e);
// [추가] 예전엔 콘솔에만 찍고 조용히 실패해서 사용자가 알 방법이 없었음.
// 저장공간 초과 등으로 정밀 로그 저장이 실패해도 최소한 알림은 뜨게 하고,
// 러닝 기록(히스토리 리스트) 자체는 별개로 이미 저장 완료된 상태임을 명확히 알려준다.
const isKo = this.getLang() === 'ko';
alert(isKo
  ? '정밀 로그 저장에 실패했어요 (저장공간 부족). 러닝 기록 자체는 정상적으로 저장되었습니다.'
  : 'Failed to save the precision log (storage full). Your run record itself was saved normally.');
return false;
}
}
savePrecisionLog(log, devicePos, activityMode, proRun, calib) { // [수정] 착용 위치를 로그와 함께 저장해 나중에 export해도 어느 위치 기록인지 확인 가능하게 함
if (!log || !log.length) return;
// [추가] 초장거리(예: 마라톤/울트라, 3시간+) 러닝은 초당 샘플이 수만 개까지 쌓여
// localStorage 용량 한도를 넘길 수 있음. 5000개(초당 기록 기준 약 1시간 23분 분량)를
// 넘으면 균등한 간격으로 솎아내서, 정밀도는 약간 낮아지더라도 저장 자체는 항상 성공하게 함.
const MAX_SAMPLES = 5000;
let finalLog = log;
let downsampled = false;
if (log.length > MAX_SAMPLES) {
const step = Math.ceil(log.length / MAX_SAMPLES);
finalLog = log.filter((_, i) => i % step === 0);
downsampled = true;
}
const list = this.loadPrecisionLogs();
// [추가] isFreerun: 프리런은 착용 위치가 devicePos에 기록되지 않으므로(null),
// 이 플래그로 "FREE RUN" 로그임을 구분한다. [수정 2026-09-20] 가민 분석실은 이제 이 플래그를
// 5번째 위치('freerun')로 취급해 GCT/수직진동을 비교·보정한다(다른 4개 위치와 독립).
list.unshift({ id: 'plog_' + Date.now(), savedAt: new Date().toISOString(), log: finalLog, downsampled: downsampled, devicePos: devicePos || null, isFreerun: activityMode === 'freerun', isTrail: activityMode === 'trail', isTreadmill: activityMode === 'treadmill', proRun: (proRun === true || proRun === false) ? proRun : null, calib: (calib && typeof calib === 'object') ? calib : null }); // [추가 2026-11-15] 이 로그를 만든 러닝에 적용돼 있던 계수
// [수정] localStorage 용량 보호 + "지난 로그가 쌓여봐야 소용없다"는 사용 패턴 반영.
// [수정] 최근 10개 → 30개까지 보관 (용량 부족 시 오래된 것부터 자동 정리: savePrecisionLogsCapped).
this.savePrecisionLogsCapped(list);
}
deletePrecisionLog(id) {
const list = this.loadPrecisionLogs().filter(item => item.id !== id);
this.savePrecisionLogsList(list);
if (typeof ui !== 'undefined') ui.renderPrecisionLogList();
// [추가] 설정 탭(PRECISION LOGS)과 가민 분석실(AUTO-SAVED LOGS)은 같은 데이터를
// 화면만 다르게 보여주는 것이므로, 한쪽에서 삭제해도 다른 쪽이 바로 갱신되도록
// 기존 garmin.render()를 재사용 (새 갱신 로직 만들지 않음).
if (typeof garmin !== 'undefined' && garmin.render) garmin.render();
}
async clearAllPrecisionLogs() {
const isKo = this.getLang() === 'ko';
if (!this.loadPrecisionLogs().length) return;
if (await appConfirm(isKo ? '저장된 정밀 로그를 전부 삭제할까요? 이 작업은 되돌릴 수 없습니다.' : 'Delete all saved precision logs? This cannot be undone.')) {
this.savePrecisionLogsList([]);
if (typeof ui !== 'undefined') ui.renderPrecisionLogList();
if (typeof garmin !== 'undefined' && garmin.render) garmin.render(); // [추가] 가민 분석실도 함께 갱신
}
}
// [추가] "CLEAR ALL LOGS" 버튼: 폰에 저장된 정밀 로그(oppaRunPrecisionLogs)와
// 가민 분석실(SETTINGS > GARMIN 탭)에 가져온 FIT 기록/비교용 CSV 로그를 한 번에 정리.
// CLEAR ALL HISTORY(러닝 기록 자체)와는 별개이며, 서로의 데이터를 건드리지 않는다.
async clearAllLogs() {
const lang = this.getLang();
if (await appConfirm(translations[lang].confirmClearLogs)) {
this.savePrecisionLogsList([]);
if (typeof ui !== 'undefined') ui.renderPrecisionLogList();
if (typeof garmin !== 'undefined' && garmin.clearAllSilent) garmin.clearAllSilent();
alert(translations[lang].alertLogsCleared);
}
}
// [수정 2026-09-25] 세팅 화면 버튼은 필요 없다는 피드백 반영 — UI에는 노출하지 않고,
// 콘솔(크롬 원격 디버깅 등)에서 직접 호출하는 개발자 전용 함수로 둔다.
// storage.previewCadenceMigration(): 저장 안 하고 예전값→새값만 console.table로 확인(dry-run).
// storage.applyCadenceMigration(): 확인 후 실제로 history에 반영하고 싶을 때만 호출.
// 매칭 방식은 기존과 동일 — record.id와 정밀로그 id('plog_'+Date.now())가 둘 다 생성 시점의
// Date.now()라는 점을 이용해 가장 가까운 타임스탬프로 매칭(같은 러닝 종료 시 record.id 저장
// 직후 savePrecisionLog가 호출되므로 보통 수백ms 이내, 30초까지 허용). 정밀 로그는 최근 30개만
// 보관되므로, 그보다 오래된 기록은 매칭되는 로그가 없어 preview에도 matched:false로만 표시된다.
_matchPrecisionLogForRecord(rec, plogs, toleranceMs) {
let best = null, bestDiff = Infinity;
for (const p of plogs) {
if (!p || typeof p.id !== 'string' || !p.log || p.log.length < 5) continue;
const pTime = parseInt(p.id.replace('plog_', ''), 10);
if (isNaN(pTime) || typeof rec.id !== 'number') continue;
const diff = Math.abs(pTime - rec.id);
if (diff < bestDiff) { bestDiff = diff; best = p; }
}
return (best && bestDiff <= toleranceMs) ? best : null;
}
previewCadenceMigration() {
const history = this.loadHistory();
const plogs = this.loadPrecisionLogs();
const MATCH_TOLERANCE_MS = 30000;
const rows = history.map(rec => {
const best = this._matchPrecisionLogForRecord(rec, plogs, MATCH_TOLERANCE_MS);
if (!best) return { date: rec.date, title: rec.title, oldCadence: rec.cadence, newCadence: null, matched: false };
const newCadence = computeOsCadenceField(best.log, 'stepDetectorCnt');
return { date: rec.date, title: rec.title, oldCadence: rec.cadence, newCadence: newCadence != null ? Math.round(newCadence) : null, matched: newCadence != null };
});
console.table(rows);
return rows;
}
applyCadenceMigration() {
const history = this.loadHistory();
const plogs = this.loadPrecisionLogs();
const MATCH_TOLERANCE_MS = 30000;
let updatedCount = 0;
const newHistory = history.map(rec => {
const best = this._matchPrecisionLogForRecord(rec, plogs, MATCH_TOLERANCE_MS);
if (!best) return rec;
const newCadence = computeOsCadenceField(best.log, 'stepDetectorCnt');
if (newCadence == null) return rec;
const updatedRec = Object.assign({}, rec);
let changed = false;
const roundedCadence = Math.round(newCadence);
if (updatedRec.cadence !== roundedCadence) { updatedRec.cadence = roundedCadence; changed = true; }
if (Array.isArray(updatedRec.diagSplits) && updatedRec.diagSplits.length) {
let prevT = 0;
updatedRec.diagSplits = updatedRec.diagSplits.map(s => {
const toSec = (typeof s.t_sec === 'number') ? s.t_sec : prevT;
const seg = computeDiagSegmentCadenceFromPrecLog(best.log, prevT, toSec);
prevT = toSec;
if (seg == null) return s;
changed = true;
return Object.assign({}, s, { avgCadence: Math.round(seg.cadence), cadN: seg.n });
});
}
if (changed) updatedCount++;
return updatedRec;
});
localStorage.setItem(this.HISTORY_KEY, JSON.stringify(newHistory));
if (typeof ui !== 'undefined') {
if (ui.updateHistoryList) ui.updateHistoryList();
if (ui.updateTotalStats) ui.updateTotalStats();
}
console.log('[migrateCadence] updated ' + updatedCount + ' / ' + history.length + ' records (' + (history.length - updatedCount) + ' had no matching precision log).');
}
buildPrecisionCsv(log, devicePos, proRun, calib) {
// [수정] device_pos 컬럼 추가: 이 로그 전체가 어느 착용 위치(chest/waist/armband/hand)로
// 뛴 러닝인지 매 행에 동일한 값으로 남겨서, export한 CSV만 봐도 확인 가능하게 함.
// 기존엔 이 정보가 CSV 어디에도 없어서, 같은 날 위치를 바꿔가며 여러 번 뛰면
// 어느 로그가 어느 위치였는지 나중에 구분할 방법이 없었음.
// [추가] step_detector_cnt / step_counter_steps 컬럼 추가: 안드로이드 네이티브 걸음
// 센서(TYPE_STEP_DETECTOR 누적 이벤트 수, TYPE_STEP_COUNTER 기준 이번 러닝 걸음수)를
// 자체 알고리즘 케이던스와 나란히 비교할 수 있게 남겨둔다 (가민 비교 화면 교차검증용).
// [추가] alt_m 컬럼: GPS 기반 현재 고도(this.state.currentAlt, m 단위). 기존엔 정밀 로그에
// 고도가 전혀 기록되지 않아 DIAG 화면의 고도 그래프를 이 로그만으로는 재구성할 수 없었음.
const headers = ['t_sec','timestamp','lat','lng','gps_accuracy_m','dist_km','speed_kmh','cadence_spm','gct_ms','flight_pct','step_length_m','step_length_window_m','step_length_instant_m','vert_osc_mm','alt_m','hr_bpm','hr_zone','rot_peak_dps','gyro_alpha_dps','gyro_beta_dps','gyro_gamma_dps','device_pos','step_detector_cnt','step_counter_steps','gct_measured_cnt','gct_fallback_cnt','gct_clamped_cnt','lean_angle_deg','lean_forward_deg','lean_lateral_deg','vert_osc_raw','run_mode','alt_gps_raw_m','alt_baro_raw_m','alt_src','grade_pct','ascent_m','descent_m','vert_basis']; // [수정 2026-10-13] run_mode(lite/pro) 열을 맨 끝에 추가 — 기존 열 순서는 그대로
const _runModeStr = proRun === true ? 'pro' : (proRun === false ? 'lite' : '');
// (이전 주석) [수정 2026-09-21] vert_osc_raw(vertScale 미적용 원시 진폭) 열을 맨 끝에 추가 — 기존 열 순서는 그대로
const rows = log.map(r => [r.t, r.timestamp || '', r.lat || '', r.lng || '', r.gpsAcc != null ? r.gpsAcc : '', r.distKm, r.speedKmh, r.cadence, r.gctMs, r.flightPct, r.stepLengthM != null ? r.stepLengthM : '', r.stepLengthWindowM != null ? r.stepLengthWindowM : '', r.stepLengthInstantM != null ? r.stepLengthInstantM : '', r.vertOscMm != null ? r.vertOscMm : '', r.altM != null ? r.altM : '', r.hrBpm, r.hrZone, r.rotPeakDps != null ? r.rotPeakDps : '', r.gyroAlpha != null ? r.gyroAlpha : '', r.gyroBeta != null ? r.gyroBeta : '', r.gyroGamma != null ? r.gyroGamma : '', devicePos || '', r.stepDetectorCnt != null ? r.stepDetectorCnt : '', r.stepCounterSteps != null ? r.stepCounterSteps : '', r.gctMeasuredCnt != null ? r.gctMeasuredCnt : '', r.gctFallbackCnt != null ? r.gctFallbackCnt : '', r.gctClampedCnt != null ? r.gctClampedCnt : '', r.leanAngleDeg != null ? r.leanAngleDeg : '', r.leanForwardDeg != null ? r.leanForwardDeg : '', r.leanLateralDeg != null ? r.leanLateralDeg : '', r.vertOscRaw != null ? r.vertOscRaw : '', _runModeStr, r.altGpsRawM != null ? r.altGpsRawM : '', r.altBaroRawM != null ? r.altBaroRawM : '', r.altSrc != null ? r.altSrc : '', r.gradePct != null ? r.gradePct : '', r.ascentM != null ? r.ascentM : '', r.descentM != null ? r.descentM : '', r.vertBasis || ''].join(','));
// [추가 2026-11-15] 마지막 열 calib: 이 로그를 만든 러닝의 계수(첫 행에만, 'k=v;k=v' 형식 — 콤마 없음). 예전 CSV는 이 열이 없어도 그대로 읽힌다.
const _calibStr = (calib && typeof calib === 'object') ? Object.keys(calib).filter(function (k) { return typeof calib[k] === 'number'; }).map(function (k) { return k + '=' + calib[k]; }).join(';') : '';
return headers.join(',') + ',calib' + '\n' + rows.map(function (row, i) { return row + ',' + (i === 0 ? _calibStr : ''); }).join('\n');
}
downloadCsvFile(csvStr, fileName) {
const isKo = this.getLang() === 'ko';
saveTextFileNative(csvStr, fileName, 'text/csv;charset=utf-8', isKo);
}
exportPrecisionLogById(id) {
const isKo = this.getLang() === 'ko';
const list = this.loadPrecisionLogs();
const idx = list.findIndex(item => item.id === id);
const entry = idx >= 0 ? list[idx] : null;
if (!entry || !entry.log || !entry.log.length) {
alert(isKo ? '로그를 찾을 수 없습니다.' : 'Could not find this log.');
return;
}
const csvStr = this.buildPrecisionCsv(entry.log, entry.isFreerun ? 'freerun' : (entry.isTrail ? 'trail' : (entry.isTreadmill ? 'treadmill' : entry.devicePos)), entry.proRun, entry.calib); // [수정] 프리런 로그는 device_pos에 'freerun'으로 남겨 재가져오기 시에도 구분
const d = new Date(entry.savedAt);
// [수정] 파일명이 'precision-log-2026-07-19-214457'처럼 너무 길어진다는 피드백에 따라
// 화면에 표시되는 순서번호(#1, #2...)를 그대로 재사용해 짧게 축약. 연도는 생략(월일만).
// [수정] 최근 30개까지만 보관되므로 5자리까지 채울 필요가 없음. 2자리로 축약.
const numStr = String(idx + 1).padStart(2, '0');
const dateStr = String(d.getMonth() + 1).padStart(2,'0') + String(d.getDate()).padStart(2,'0'); // MMDD, 연도 생략
const timeStr = d.toTimeString().slice(0,8).replace(/:/g,'');
const posSuffix = entry.isFreerun ? '.freerun' : entry.isTrail ? '.trail' : entry.isTreadmill ? '.treadmill' : (entry.devicePos ? ('.' + entry.devicePos) : '');
const modeSuffix = entry.proRun === true ? '.pro' : (entry.proRun === false ? '.lite' : '');
const fileName = 'log-' + numStr + '.' + dateStr + '.' + timeStr + posSuffix + modeSuffix + '.csv';
this.downloadCsvFile(csvStr, fileName);
}
// [추가] buildPrecisionCsv가 만든 CSV(헤더: t_sec,timestamp,lat,...,gyro_gamma_dps)를
// 다시 log 배열(r.t, r.timestamp, ... 형태)로 되돌린다. export 포맷과
// 반드시 1:1로 맞아야 하므로 헤더 이름을 그대로 키로 써서 컬럼 순서가 바뀌어도 안전하게 파싱.
parsePrecisionCsv(text) {
const lines = text.split(/\r?\n/).filter(l => l.trim().length);
if (lines.length < 2) return null;
const headers = lines[0].split(',').map(h => h.trim());
const idx = {};
headers.forEach((h, i) => { idx[h] = i; });
const num = (v) => (v === undefined || v === '') ? null : parseFloat(v);
const log = [];
for (let i = 1; i < lines.length; i++) {
const cols = lines[i].split(',');
if (cols.length < 2) continue;
log.push({
t: num(cols[idx['t_sec']]),
timestamp: cols[idx['timestamp']] || '',
lat: num(cols[idx['lat']]),
lng: num(cols[idx['lng']]),
gpsAcc: num(cols[idx['gps_accuracy_m']]),
distKm: num(cols[idx['dist_km']]),
speedKmh: num(cols[idx['speed_kmh']]),
cadence: num(cols[idx['cadence_spm']]),
gctMs: num(cols[idx['gct_ms']]),
flightPct: num(cols[idx['flight_pct']]),
stepLengthM: num(cols[idx['step_length_m']]),
stepLengthWindowM: num(cols[idx['step_length_window_m']]),
stepLengthInstantM: num(cols[idx['step_length_instant_m']]),
vertOscMm: num(cols[idx['vert_osc_mm']]),
hrBpm: num(cols[idx['hr_bpm']]),
hrZone: cols[idx['hr_zone']] || '',
rotPeakDps: num(cols[idx['rot_peak_dps']]),
gyroAlpha: num(cols[idx['gyro_alpha_dps']]),
gyroBeta: num(cols[idx['gyro_beta_dps']]),
gyroGamma: num(cols[idx['gyro_gamma_dps']]),
gctMeasuredCnt: num(cols[idx['gct_measured_cnt']]),
gctFallbackCnt: num(cols[idx['gct_fallback_cnt']]),
gctClampedCnt: num(cols[idx['gct_clamped_cnt']]),
runMode: cols[idx['run_mode']] || '',
devicePos: cols[idx['device_pos']] || '', // [추가] 내보내기(device_pos 컬럼)를 다시 불러올 때도 위치 정보가 유지되도록
leanAngleDeg: num(cols[idx['lean_angle_deg']]),
leanForwardDeg: num(cols[idx['lean_forward_deg']]),
leanLateralDeg: num(cols[idx['lean_lateral_deg']]),
vertBasis: cols[idx['vert_basis']] || '',
vertOscRaw: num(cols[idx['vert_osc_raw']]), // [수정 2026-09-21] 예전 CSV(열 없음)는 idx가 undefined → null로 안전하게 처리됨
gctCorrMs: num(cols[idx['gct_corr_ms']]),
vertOscCorrMm: num(cols[idx['vert_osc_corr_mm']]),
gctRawMs: num(cols[idx['gct_raw_ms']]),
flightRawPct: num(cols[idx['flight_raw_pct']]),
vertOscUncorrMm: num(cols[idx['vert_osc_uncorr_mm']]),
altM: num(cols[idx['alt_m']]), altGpsRawM: num(cols[idx['alt_gps_raw_m']]), altBaroRawM: num(cols[idx['alt_baro_raw_m']]), altSrc: cols[idx['alt_src']] || '', gradePct: num(cols[idx['grade_pct']]), ascentM: num(cols[idx['ascent_m']]), descentM: num(cols[idx['descent_m']]) // [추가 2026-10-21] 고도 컬럼(예전 CSV는 열이 없어 null)
});
}
// [추가 2026-11-15] calib 열(첫 행의 'k=v;k=v')을 읽어 로그 배열에 calibMeta로 붙여 둔다 (가져오기 때 항목의 calib로 저장).
try {
  if (idx['calib'] !== undefined) {
    for (let i = 1; i < lines.length; i++) {
      const cs = (lines[i].split(',')[idx['calib']] || '').trim();
      if (!cs) continue;
      const o = {};
      cs.split(';').forEach(function (kv) { const a = kv.split('='); const v = parseFloat(a[1]); if (a[0] && isFinite(v)) o[a[0]] = v; });
      if (Object.keys(o).length) log.calibMeta = o;
      break;
    }
  }
} catch (e) {}
return log;
}
// [추가] .csv 파일뿐 아니라 .json 파일도 그대로 불러올 수 있도록 포맷을 자동 감지하는 통합 파서.
// - JSON: 배열([{...}, ...]) 또는 { log:[...] } / { rows:[...] } 형태를 지원.
//   각 row는 camelCase 키(t, distKm, gpsAcc...)와 CSV 헤더 키(t_sec, dist_km, gps_accuracy_m...) 둘 다 인식.
// - JSON 파싱에 실패하거나 JSON 형태가 아니면 기존 parsePrecisionCsv(콤마 구분)로 폴백.
normalizePrecisionRows(rows) {
const num = (v) => (v === undefined || v === null || v === '') ? null : parseFloat(v);
const pick = (r, camel, snake) => (r[camel] !== undefined ? r[camel] : r[snake]);
return rows.map(r => ({
t: num(pick(r, 't', 't_sec')),
timestamp: r.timestamp || '',
lat: num(r.lat),
lng: num(r.lng),
gpsAcc: num(pick(r, 'gpsAcc', 'gps_accuracy_m')),
distKm: num(pick(r, 'distKm', 'dist_km')),
speedKmh: num(pick(r, 'speedKmh', 'speed_kmh')),
cadence: num(pick(r, 'cadence', 'cadence_spm')),
gctMs: num(pick(r, 'gctMs', 'gct_ms')),
flightPct: num(pick(r, 'flightPct', 'flight_pct')),
stepLengthM: num(pick(r, 'stepLengthM', 'step_length_m')),
stepLengthWindowM: num(pick(r, 'stepLengthWindowM', 'step_length_window_m')),
stepLengthInstantM: num(pick(r, 'stepLengthInstantM', 'step_length_instant_m')),
vertOscMm: num(pick(r, 'vertOscMm', 'vert_osc_mm')),
hrBpm: num(pick(r, 'hrBpm', 'hr_bpm')),
hrZone: r.hrZone || r.hr_zone || '',
rotPeakDps: num(pick(r, 'rotPeakDps', 'rot_peak_dps')),
gyroAlpha: num(pick(r, 'gyroAlpha', 'gyro_alpha_dps')),
gyroBeta: num(pick(r, 'gyroBeta', 'gyro_beta_dps')),
gyroGamma: num(pick(r, 'gyroGamma', 'gyro_gamma_dps')),
gctMeasuredCnt: num(pick(r, 'gctMeasuredCnt', 'gct_measured_cnt')),
gctFallbackCnt: num(pick(r, 'gctFallbackCnt', 'gct_fallback_cnt')),
gctClampedCnt: num(pick(r, 'gctClampedCnt', 'gct_clamped_cnt')),
runMode: r.runMode || r.run_mode || '',
devicePos: r.devicePos || r.device_pos || '', // [추가] CSV와 동일하게 위치 정보 유지
leanAngleDeg: num(pick(r, 'leanAngleDeg', 'lean_angle_deg')),
leanForwardDeg: num(pick(r, 'leanForwardDeg', 'lean_forward_deg')),
leanLateralDeg: num(pick(r, 'leanLateralDeg', 'lean_lateral_deg')),
vertBasis: r.vertBasis || r.vert_basis || '',
vertOscRaw: num(pick(r, 'vertOscRaw', 'vert_osc_raw')), // [수정 2026-09-21]
gctCorrMs: num(pick(r, 'gctCorrMs', 'gct_corr_ms')),
vertOscCorrMm: num(pick(r, 'vertOscCorrMm', 'vert_osc_corr_mm')),
gctRawMs: num(pick(r, 'gctRawMs', 'gct_raw_ms')),
flightRawPct: num(pick(r, 'flightRawPct', 'flight_raw_pct')),
vertOscUncorrMm: num(pick(r, 'vertOscUncorrMm', 'vert_osc_uncorr_mm')),
altM: num(pick(r, 'altM', 'alt_m')), altGpsRawM: num(pick(r, 'altGpsRawM', 'alt_gps_raw_m')), altBaroRawM: num(pick(r, 'altBaroRawM', 'alt_baro_raw_m')), altSrc: r.altSrc || r.alt_src || '', gradePct: num(pick(r, 'gradePct', 'grade_pct')), ascentM: num(pick(r, 'ascentM', 'ascent_m')), descentM: num(pick(r, 'descentM', 'descent_m')) // [추가 2026-10-21]
})).filter(r => r.t !== null || r.distKm !== null);
}
parsePrecisionLogFile(text) {
const trimmed = (text || '').trim();
if (!trimmed) return null;
if (trimmed[0] === '[' || trimmed[0] === '{') {
try {
const data = JSON.parse(trimmed);
const rows = Array.isArray(data) ? data
: (data && Array.isArray(data.log)) ? data.log
: (data && Array.isArray(data.rows)) ? data.rows
: null;
if (rows) { const _out = this.normalizePrecisionRows(rows); if (data && !Array.isArray(data) && data.calib && typeof data.calib === 'object') _out.calibMeta = data.calib; return _out; }
} catch (e) {
// JSON이 아니거나 손상됨 -> 아래 CSV 파싱으로 폴백
}
}
return this.parsePrecisionCsv(text);
}
// [추가] 폰에 저장해둔 정밀 로그 CSV 파일을 다시 불러와서 저장 목록(최대 3개)에 추가.
// 자동 저장분과 동일한 슬롯(최근 3개)을 공유하므로, 오래된 파일을 불러오면 그만큼
// 최근 자동 기록이 밀려날 수 있음 — 가민 FIT 가져오기와 동일한 정책.
importPrecisionLogCsv(event) {
const isKo = this.getLang() === 'ko';
const file = event.target.files && event.target.files[0];
event.target.value = '';
if (!file) return;
// [수정] 확장자(file.name) 체크는 WebView 파일 선택 브릿지를 거치면
// 신뢰할 수 없어 제거. 내용 파싱 성공 여부로만 판단한다.
const reader = new FileReader();
reader.onload = (e) => {
try {
const log = this.parsePrecisionLogFile(e.target.result);
if (!log || !log.length) {
alert(isKo ? '로그 데이터를 찾지 못했어요. 파일을 확인해주세요.' : 'No log data found in this file.');
return;
}
const list = this.loadPrecisionLogs();
list.unshift({ id: 'plog_' + Date.now(), savedAt: new Date().toISOString(), log: log, imported: true, calib: log.calibMeta || null });
this.savePrecisionLogsCapped(list);
if (typeof ui !== 'undefined') ui.renderPrecisionLogList();
alert(isKo ? '정밀 로그를 불러왔습니다.' : 'Precision log imported.');
} catch (err) {
console.error('Precision log CSV import error:', err);
alert((isKo ? '파싱 중 오류: ' : 'Parsing error: ') + err.message);
}
};
reader.onerror = () => alert(isKo ? '파일을 읽을 수 없어요.' : 'Could not read the file.');
reader.readAsText(file);
}
// [추가] 데이터 가져오기: JSON 파일을 읽어 localStorage에 복원
importData(event) {
const lang = this.getLang();
const isKo = (lang === 'ko');
const file = event.target.files && event.target.files[0];
if (!file) return;
const reader = new FileReader();
reader.onload = (e) => {
try {
const data = JSON.parse(e.target.result);
if (!data || typeof data !== 'object') throw new Error('invalid');
this._pendingImportData = data;
this._pendingImportEvent = event;
const msgEl = document.getElementById('import-confirm-msg');
const cancelBtn = document.getElementById('btn-import-cancel');
const okBtn = document.getElementById('btn-import-ok');
const modal = document.getElementById('import-confirm-modal');
if(msgEl) msgEl.textContent = isKo ? '가져온 백업 파일로 설정, 러닝 기록, 정밀 로그, 가민 분석실 데이터, 크루 로컬 프로필 등 앱의 모든 데이터를 덮어씁니다. 계속할까요?' : 'This will overwrite ALL app data — settings, run history, precision logs, Garmin data, and your local crew profile — with the imported backup. Continue?';
if(cancelBtn) cancelBtn.textContent = isKo ? '취소' : 'CANCEL';
if(okBtn) okBtn.textContent = isKo ? '가져오기' : 'IMPORT';
openModal(modal);
} catch (err) {
ui.showAppAlert(isKo ? '파일을 읽을 수 없습니다. 올바른 백업 파일인지 확인하세요.' : 'Could not read file. Please check it is a valid backup file.');
}
event.target.value = '';
};
reader.readAsText(file);
}
saveProfile(profile) {
// [추가 2026-10-08] 보정계수 스위치: OFF면 플랫 필드(calcStride/GPS거리 등이 읽는 값)를 항상 1.0으로 저장.
// 위치별 저장값(...ByPos)은 그대로 보존되므로 ON으로 바꾸면 원래 값이 되살아난다.
// ByPos 맵이 아직 없는(=구버전 단일슬롯 마이그레이션 전) 프로필은 일부러 건드리지 않는다:
// MotionManager 초기화의 마이그레이션이 플랫 필드 값을 읽어 ByPos로 옮겨 담기 때문에,
// 그 전에 1.0으로 덮어쓰면 기존 사용자 보정값/출고 기본값이 유실된다. (마이그레이션 직후엔 OFF면 1.0으로 동기화·저장됨)
try {
  let _on = profile.calibFactorsEnabled;
  if (typeof _on !== 'boolean') {
    const _raw = localStorage.getItem(this.PROFILE_KEY);
    _on = _raw ? (JSON.parse(_raw).calibFactorsEnabled === true) : false;
  }
  profile.calibFactorsEnabled = (_on === true);
  if (!calibFactorsFlag(profile) && profile.strideCorrectionFactorByPos) {
    profile.strideCorrectionFactor = 1.0; profile.gpsDistCorrectionFactor = 1.0;
    profile.cadCorrectionFactor = 1.0; profile.paceCorrectionFactor = 1.0;
  }
} catch (e) { jrLogErr('profileFactorReset', e); }
localStorage.setItem(this.PROFILE_KEY, JSON.stringify(profile));
}
loadProfile() {
// [기본값 안내] defaultProfile의 strideCorrectionFactor 등도 위와 동일 — 가슴(chest) 전용
// "현재 기본값"이며, 가민분석실에서 가슴을 보정 후 다운로드→커밋하면 그 시점 값으로 자동 갱신됨.
// [CALIB_ANCHOR:DEFAULT_PROFILE] 캘리브레이션 스니펫(코드 반영용)을 여기 strideCorrectionFactor/gpsDistCorrectionFactor/cadCorrectionFactor/paceCorrectionFactor에 반영하세요.
const defaultProfile = { h: 175, hu: "cm", w: 70, wu: "kg", age: 30, devicePos: "chest", calibFactorsEnabled: false, strideCorrectionFactor: 1.048, gpsDistCorrectionFactor: 1.000 /*원본 0.971*/, cadCorrectionFactor: 1.003, paceCorrectionFactor: 0.973 }; // [수정 2026-08-29] SETTINGS > SHOW CURRENT DATA 가슴 캘리브레이션 최종 적용값(노란색)으로 갱신: stride 1.078→1.006, gps 0.976→0.997, cad 1.085→1.000(중립값 유지, 이번 캘리브레이션에서 추가 조정 없었음), pace 0.992→0.995. 이전 실측값(1.078/0.976/1.085/0.992, 2026-08-16 리셋 시점 값)은 이 시점 기준으로 대체.
const data = localStorage.getItem(this.PROFILE_KEY);
// [수정] 기존 저장 데이터에 새 필드(age, devicePos)가 없을 경우 기본값으로 보완
const _loaded = data ? Object.assign({}, defaultProfile, JSON.parse(data)) : defaultProfile;
// [추가 2026-11-15] 거리 스무딩 도입: 저장돼 있던 GPS 거리 보정계수(위치별 포함)를 1회만 1.0으로 되돌린다(재캘리브레이션 필요).
if (data && !_loaded[DIST_SMOOTH_MIGRATION_KEY]) {
  try {
    _loaded.gpsDistCorrectionFactorPreSmooth = _loaded.gpsDistCorrectionFactorByPos ? Object.assign({}, _loaded.gpsDistCorrectionFactorByPos) : undefined; // 원복용 백업
    _loaded.gpsDistCorrectionFactorFlatPreSmooth = _loaded.gpsDistCorrectionFactor;
    _loaded.gpsDistCorrectionFactor = 1.0;
    if (_loaded.gpsDistCorrectionFactorByPos) { Object.keys(_loaded.gpsDistCorrectionFactorByPos).forEach(function (k) { _loaded.gpsDistCorrectionFactorByPos[k] = 1.0; }); }
    _loaded[DIST_SMOOTH_MIGRATION_KEY] = true;
    localStorage.setItem(this.PROFILE_KEY, JSON.stringify(_loaded));
  } catch (e) {}
}
// [추가 2026-10-08] 보정계수 스위치 OFF면 읽는 쪽에서도 4개 계수를 1.0으로 돌려준다(저장값 ByPos는 그대로).
if (!calibFactorsFlag(_loaded) && _loaded.strideCorrectionFactorByPos) { // ByPos 없는 프로필은 마이그레이션이 끝날 때까지 원본 유지
  _loaded.strideCorrectionFactor = 1.0; _loaded.gpsDistCorrectionFactor = 1.0;
  _loaded.cadCorrectionFactor = 1.0; _loaded.paceCorrectionFactor = 1.0;
}
return _loaded;
}
getLang() { return localStorage.getItem(this.LANG_KEY) || 'en'; }
setLang(lang) { localStorage.setItem(this.LANG_KEY, lang); }

getMapTheme() { return localStorage.getItem(this.MAP_THEME_KEY) || 'light'; }
setMapTheme(theme) { localStorage.setItem(this.MAP_THEME_KEY, theme); }
getUnit() { return localStorage.getItem(this.UNIT_KEY) || 'km'; }
setUnit(unit) { localStorage.setItem(this.UNIT_KEY, unit); }
getGender() { return localStorage.getItem(this.GENDER_KEY) || 'male'; }
setGender(gender) { localStorage.setItem(this.GENDER_KEY, gender); }
getAutoPause() { return localStorage.getItem(this.AUTO_PAUSE_KEY) === 'on'; }
setAutoPause(enabled) { localStorage.setItem(this.AUTO_PAUSE_KEY, enabled ? 'on' : 'off'); }
getPrecisionLogEnabled() { return localStorage.getItem(this.PRECISION_LOG_ENABLED_KEY) === 'on'; }
setPrecisionLogEnabled(enabled) { localStorage.setItem(this.PRECISION_LOG_ENABLED_KEY, enabled ? 'on' : 'off'); }
getLeanAngleEnabled() { return localStorage.getItem(this.LEAN_ANGLE_ENABLED_KEY) === 'on'; }
setLeanAngleEnabled(enabled) { localStorage.setItem(this.LEAN_ANGLE_ENABLED_KEY, enabled ? 'on' : 'off'); }
// [추가] 캘리브레이션 완료 알림음 종류/볼륨
getCalibSoundType() { return localStorage.getItem(this.CALIB_SOUND_TYPE_KEY) || 'opening-bell'; }
setCalibSoundType(type) { localStorage.setItem(this.CALIB_SOUND_TYPE_KEY, type); }
getCalibSoundVolume() { const v = parseInt(localStorage.getItem(this.CALIB_SOUND_VOLUME_KEY), 10); return isNaN(v) ? 80 : Math.max(0, Math.min(100, v)); }
setCalibSoundVolume(vol) { localStorage.setItem(this.CALIB_SOUND_VOLUME_KEY, String(Math.max(0, Math.min(100, vol)))); }
getActivityMode() { return localStorage.getItem(this.ACTIVITY_MODE_KEY) || 'run'; }
// [추가] 개발자 모드 on/off — 가민 캘리브레이션 등 일반 유저에게 불필요한 메뉴를 숨기는 용도.
getDevMode() { try { return premium.tier() === 'dev'; } catch (e) { return false; } } // [수정 2026-12-06] 화면에 적용된 등급이 dev(관리자 계정, 미리보기 중이면 제외)일 때만 true
setDevMode(on) { /* [수정 2026-10-16] 더 이상 저장하지 않음(백업 복원 호환용으로 남김) */ }
setActivityMode(mode) { localStorage.setItem(this.ACTIVITY_MODE_KEY, mode); }
// [추가] 최초 실행 온보딩 완료 여부
getOnboardingDone() { return sessionStorage.getItem(this.ONBOARDING_DONE_KEY) === '1'; }
setOnboardingDone(done) { sessionStorage.setItem(this.ONBOARDING_DONE_KEY, done ? '1' : '0'); }
}
