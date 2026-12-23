/**
 * 学級ポータルの 画面の部品（CW-5a・2026-11-16）。
 *   PortalCard      … ホーム：名乗りの入口（kit の JoinSettingsRow。0000・0 で デモモード）と スタミナ（共通＋町）。おためし・体験版・デモの説明
 *   SortieStamina   … 出撃の前（陣地づくりの「出撃！」の上）：この出撃で使う町・町のスタミナ・共通・1回の数・ことわられたわけ
 * つないでいないビルドでは どちらも何も出さない（今までどおり）。
 */
import React, { useState } from 'react';
import { JoinSettingsRow } from 'learning-app-kit/react';
import { isTrial } from 'learning-app-kit/sync';
import { SANMON_RULES, SANMON_UNITS } from 'learning-app-kit/sanmon';
import { PORTAL, isPortalConfigured } from './config';
import { isDemo } from './demoMode';
import { enterDemo, exitDemo } from './saveProfile';
import { usePortal, sortieLock } from './usePortal';
import { sortieStamina, candidateTowns, townRuleText } from './stamina';
import { NO_UNITS_MESSAGE, SCOPE_UNAVAILABLE_MESSAGE } from './scope';
import { trialStaminaStatus, useTrialStaminaRev } from './trialStamina';
import { training } from './training';
import { Button, Icon, Panel } from '../components/ui';


/** 開発の画面の確かめで「名乗っている」を差しかえたときも出す */
const portalOn = (): boolean => isPortalConfigured || !!usePortal.getState().student;

export const PortalCard: React.FC = () => {
  const student = usePortal((s) => s.student);
  const status = usePortal((s) => s.status);
  const loaded = usePortal((s) => s.loaded);
  const modes = usePortal((s) => s.modes);
  const [openJoin, setOpenJoin] = useState(false);
  if (!portalOn()) return null;
  const trial = isTrial();
  const towns = Object.entries(status?.towns ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k, n]) => ({ name: SANMON_UNITS.find((u) => u.key === k)?.name ?? k, n }));
  const lock = student ? sortieLock(modes) : null;
  const demo = !student && !trial && isDemo();

  return (
    <Panel className="mt-3" data-testid="portal-card">
        {student ? (
          <>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-cw-14 font-bold" style={{ color: 'var(--cw-fg-2)' }}>がっきゅうコード {student.joinCode}・{student.number}ばん</span>
              <span className="flex items-center gap-1.5 text-cw-14 font-bold" style={{ color: 'var(--cw-reward)' }} data-testid="stamina-common">
                <Icon name="energy" size={22} />スタミナ 共通 <span className="font-cw-num">{loaded ? status?.stamina ?? 0 : '…'}</span>
                <span style={{ color: 'var(--cw-fg-3)' }}>/{SANMON_RULES.maxStamina}</span>
              </span>
            </div>
            {loaded && (
              <p className="text-cw-12 mt-1" style={{ color: 'var(--cw-fg-2)' }}>
                {towns.length > 0
                  ? <>町の スタミナ：{towns.map((t) => `『${t.name}』${t.n}`).join('・')}</>
                  : 'ホームの「くんれんじょう」か 単元アプリで れんしゅうすると、その単元の 町の スタミナが たまるよ（SANMON と おなじ スタミナ）'}
              </p>
            )}
            <p className="text-cw-12 mt-1" style={{ color: 'var(--cw-fg-3)' }}>出撃1回で スタミナを つかうよ（SANMON の ぼうけんの バトル1回と おなじ）。たりなくなったら「くんれんじょう」で ためよう。</p>
            {lock && (
              <p className="flex items-center gap-1.5 text-cw-14 mt-2 font-bold" style={{ color: 'var(--cw-danger)' }} data-testid="portal-lock">
                <Icon name="lock" size={18} />{lock}
              </p>
            )}
          </>
        ) : trial ? (
          <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>いまは たいけんばん。くんれんじょうで スタミナを ためよう。きろくは のこらないよ。</p>
        ) : demo ? (
          <div className="text-center" data-testid="portal-demo">
            <p className="text-cw-16 font-black" style={{ color: 'var(--cw-reward)' }}>デモモード</p>
            <p className="text-cw-12 mt-1 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>
              すべての 章と 3つの 段が えらべるよ。かけらは ぜんぶ 8。スタミナは つかわず、きろくも セーブも どこにも おくられないよ（セーブは この たんまつの デモ用）。
            </p>
            <Button variant="secondary" size="sm" className="mt-2" onClick={exitDemo} data-testid="demo-exit">デモを おわる</Button>
          </div>
        ) : (
          <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }} data-testid="portal-otameshi">
            いまは <b style={{ color: 'var(--cw-fg)' }}>おためし</b>。くんれんじょうで スタミナを ためよう。きろくは 先生に とどかないし、
            おためしの セーブは がっきゅうコードを 入れると べつに なるよ。
          </p>
        )}
        {isPortalConfigured && !trial && !demo && (
          student && !openJoin ? (
            <Button variant="ghost" size="sm" className="mt-1 underline underline-offset-4" onClick={() => setOpenJoin(true)}>がっきゅうコードを 入れなおす</Button>
          ) : (
            // 学級コード 0000・番号 0 は デモモード（先生のパスワード。SANMON と同じ）
            <div className="mt-2 bg-white rounded-xl p-2"><JoinSettingsRow config={PORTAL} onDemo={enterDemo} /></div>
          )
        )}
    </Panel>
  );
};

/** 使える町が 1つも 無いときの 文（体験版＝体験に 出している 単元が 無い／学級＝先生が 閉じた・読めない） */
const NO_TOWN_TRIAL = 'せんせいに たいけんの 単元を ひらいて もらってね';

/** おためし・体験の 出撃の前：端末の スタミナ（町・1回の数・あと何回）。くんれんじょうで ためる */
const LocalSortieStamina: React.FC<{ towns: string[]; message?: string | null; short?: boolean; onTraining?: (unit?: string) => void }> = ({ towns, message, short, onTraining }) => {
  useTrialStaminaRev((s) => s.rev);
  const st = sortieStamina(towns, trialStaminaStatus((app) => training.masteredSkills(app)));
  const rule = townRuleText(st);
  return (
    <div className="text-center pb-1.5" data-testid="sortie-otameshi">
      {st.count === 0 ? (
        <p className="text-cw-14 font-bold leading-relaxed" style={{ color: 'var(--cw-reward)' }} role="status" data-testid="sortie-no-town">{NO_TOWN_TRIAL}</p>
      ) : (
        <>
          <p className="text-cw-12" style={{ color: 'var(--cw-fg-2)' }} data-testid="sortie-rule">{rule}</p>
          <p className="text-cw-12" style={{ color: 'var(--cw-fg-2)' }} data-testid="sortie-local-line">
            くんれんじょうで スタミナを ためよう（{st.townName ? `『${st.townName}』の 町 ${st.town}/${SANMON_RULES.townCap}・` : ''}出撃 1回 {st.cost}・あと {st.times}回）
          </p>
        </>
      )}
      {message && <p className="text-cw-14 font-bold mt-1 leading-relaxed" style={{ color: 'var(--cw-reward)' }} role="status" data-testid="sortie-message">{message}</p>}
      {onTraining && st.count > 0 && (short || !st.enough) && (
        <Button variant="reward" size="sm" fullWidth className="mt-2" onClick={() => onTraining(st.count === 1 ? towns[0] : undefined)} data-testid="sortie-to-training">
          <Icon name="energy" size={20} />くんれんじょうで スタミナを ためる
        </Button>
      )}
    </div>
  );
};

export const SortieStamina: React.FC<{
  /** この戦いで 出る 単元（区画・パトロール・伝説）。無ければ 出題の範囲の 単元ぜんぶ＝どの町でも 使える */
  units?: readonly string[];
  message?: string | null;
  /** 出撃を ことわられた わけが スタミナの たりなさ */
  short?: boolean;
  /** 「くんれんじょうへ」（スタミナが たりないとき 出す。無ければ 出さない）。使える町が 1つなら その単元を わたす */
  onTraining?: (unit?: string) => void;
  /** 名乗っている子で くんれんじょうが 閉じているときの文（🔒 と文を 出す。おためし・体験版は null） */
  trainingLock?: string | null;
}> = ({ units, message, short, onTraining, trainingLock }) => {
  const student = usePortal((s) => s.student);
  const status = usePortal((s) => s.status);
  const loaded = usePortal((s) => s.loaded);
  const scope = usePortal((s) => s.scope);
  const unavailable = usePortal((s) => s.scopeUnavailable);
  if (!portalOn()) return null;
  const towns = unavailable ? [] : candidateTowns(units, scope);
  if (!student) {
    if (isDemo()) {
      return (
        <p className="text-center text-cw-12 pb-1.5" style={{ color: 'var(--cw-fg-2)' }} data-testid="sortie-otameshi">デモ：スタミナは つかわないよ</p>
      );
    }
    // おためし・体験：端末のスタミナ（くんれんじょうで たまる）。数だけ 出す
    return <LocalSortieStamina towns={towns} message={message} short={short} onTraining={onTraining} />;
  }
  const st = sortieStamina(towns, status);
  const rule = townRuleText(st);
  return (
    <Panel pad={false} className="rounded-cw-md px-3 py-2 mb-1.5" data-testid="sortie-stamina" style={{ boxShadow: 'var(--cw-lit-reward)' }}>
      <div className="flex items-center justify-between gap-2 flex-wrap text-cw-12">
        <span className="font-bold flex items-center gap-1" style={{ color: 'var(--cw-reward)' }}><Icon name="energy" size={18} />スタミナ{st.townName ? `（『${st.townName}』の 町から）` : ''}</span>
        <span className="font-cw-num" style={{ color: 'var(--cw-fg)' }}>
          {loaded ? <>町 {st.town}/{SANMON_RULES.townCap} ・ 共通 {st.common}/{SANMON_RULES.maxStamina}</> : '…'}
        </span>
      </div>
      {rule && <div className="text-cw-12 mt-0.5" style={{ color: 'var(--cw-fg-2)' }} data-testid="sortie-rule">{rule}</div>}
      {st.count === 0 && <div className="text-cw-12 mt-0.5 font-bold" style={{ color: 'var(--cw-reward)' }} data-testid="sortie-no-town">{unavailable ? SCOPE_UNAVAILABLE_MESSAGE : NO_UNITS_MESSAGE}</div>}
      <div className="text-cw-12 mt-0.5" style={{ color: 'var(--cw-fg-2)' }}>
        出撃 1回 {st.cost}{loaded ? `・あと ${st.times}回` : ''}（町 → 共通 の じゅんに つかう。数は サーバが きめる）
      </div>
      {message && <p className="text-cw-14 font-bold mt-1.5 leading-relaxed" style={{ color: 'var(--cw-reward)' }} role="status" data-testid="sortie-message">{message}</p>}
      {onTraining && st.count > 0 && (short || (loaded && !st.enough)) && (
        <Button variant="reward" size="sm" fullWidth className="mt-2" lockReason={trainingLock ?? undefined} onClick={() => onTraining(st.count === 1 ? towns[0] : undefined)} data-testid="sortie-to-training">
          <Icon name="energy" size={20} />くんれんじょうで スタミナを ためる
        </Button>
      )}
    </Panel>
  );
};
