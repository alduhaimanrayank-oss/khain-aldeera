import { useState, useEffect } from "react";
import { emit } from "../net";
import { sfx, buzz } from "../sound";
import { Header } from "../Header";
import { Dots, BoldNames, OpGlyph, TEAM, coin, SkipButton } from "../ui";
import type { View } from "../../shared/protocol";

export function Operations({ v }: { v: View }) {
  const t = v.turn!;
  return (
    <div className="screen">
      <Header v={v} />
      <div className="card stack center">
        {t.mine ? (
          <MyTurn key={t.index} v={v} />
        ) : v.incomingMessage ? (
          <IncomingMessage key={t.index} v={v} />
        ) : v.sharedResult ? (
          <SharedScreen key={t.index} v={v} />
        ) : (
          <Bystander key={t.index} v={v} />
        )}
        <SkipButton v={v} />
      </div>
    </div>
  );
}

// other players: see WHOSE turn + the public op name + who they chose
function Bystander({ v }: { v: View }) {
  const t = v.turn!;
  return (
    <>
      <div className="op-title anim-rise">دور <b style={{ color: "var(--sand)" }}>{t.currentName}</b></div>
      <div className="op-badge anim-pop d1">
        <OpGlyph kind={t.publicKind} size={42} />
        <span className="op-name">{t.publicLabel}</span>
      </div>
      <div className="muted anim-rise d2">{t.publicDesc}</div>
      {t.publicKind === "eteraf" && t.targetName && (
        <div className="note anim-rise">يبلّغ <b style={{ color: "var(--sand)" }}>{t.targetName}</b> برسالة سرّية — بس هم الاثنين يدرون وش فيها</div>
      )}
      {t.publicKind === "sudfa" && t.targetName && (
        <div className="note anim-rise">اختار <b style={{ color: "var(--sand)" }}>{t.targetName}</b> — يشوفون النتيجة مع بعض، وانتم لا</div>
      )}
    </>
  );
}

function MyTurn({ v }: { v: View }) {
  const c = v.myCard!;
  const [opened, setOpened] = useState(false);
  useEffect(() => { sfx.yourTurn(); buzz(); }, []); // دقّتين + اهتزاز: جاء دورك
  const picked = !!c.pickedName;
  const needPick = c.needsPick && !picked;
  const isEteraf = c.type === "eteraf";
  const isSudfa = c.type === "sudfa";

  // 1) cover — you open it yourself before interacting. Show only the PUBLIC label
  //    (e.g. «برقية») so the secret subtype (غرام/خبر/…) stays hidden until you open it.
  if (!opened) {
    return (
      <>
        <div className="muted anim-rise">العملية لك بس، الباقي ما يشوفون محتواها</div>
        <div className="op-badge anim-pop d1">
          <OpGlyph kind={v.turn!.publicKind} size={48} />
          <span className="op-title xl">{v.turn!.publicLabel}</span>
        </div>
        <div className="muted anim-rise d2">{v.turn!.publicDesc}</div>
        <button className="btn anim-rise d3" onClick={() => setOpened(true)}>افتح العملية ←</button>
      </>
    );
  }

  // 2) opened — content + interaction
  return (
    <>
      <div className="op-title anim-pop">{c.title}</div>
      {c.teamLogo && <img className="team-coin team-logo anim-coin" src={coin(c.teamLogo)} width={96} height={96} alt="" />}
      <div className="note anim-rise d1"><BoldNames text={c.body} v={v} /></div>
      {c.advice && <div className="advice anim-rise d2">نصيحة: <BoldNames text={c.advice} v={v} /></div>}

      {needPick && (
        <>
          <div className="grid anim-rise d2">
            {v.players.filter((p) => p.seat !== v.you.seat).map((p) => (
              <button key={p.seat} className="choice" onClick={() => { sfx.tick(); emit("op:pick", { targetSeat: p.seat }); }}>{p.name}</button>
            ))}
          </div>
          <div className="muted anim-rise d3">اختر لاعب.</div>
        </>
      )}

      {isSudfa && picked && (
        <SudfaPanel withName={c.pickedName!} text={c.result} acked={!!c.acked} />
      )}

      {isEteraf && picked && (
        <>
          {c.result && <div className="result-line anim-pop"><BoldNames text={c.result} v={v} /></div>}
          <div className="muted anim-rise d1">بانتظار <b>{c.pickedName}</b> يفتح الرسالة ويسكّرها<Dots /></div>
        </>
      )}

      {!c.needsPick && (
        <button className="btn anim-rise d3" onClick={() => emit("op:done")}>خلّصت دوري ✓</button>
      )}
    </>
  );
}

// نقطة تفتيش — a private confession reaches the chosen player; they open then close it
function IncomingMessage({ v }: { v: View }) {
  const m = v.incomingMessage!;
  const t = v.turn!;
  const [open, setOpen] = useState(false);
  useEffect(() => { sfx.message(); }, []); // وصلتك رسالة سرّية
  return (
    <>
      <div className="op-title anim-pop">نقطة تفتيش</div>
      {!open ? (
        <>
          <div className="msg-closed anim-pop d1">وصلتك رسالة سرّية من <b>{m.from}</b></div>
          <div className="muted anim-rise d2">الطاولة تعرف إنك انت اللي تفتّش <b>{m.from}</b>.</div>
          <button className="btn anim-rise d3" onClick={() => setOpen(true)}>افتح الرسالة ←</button>
        </>
      ) : (
        <>
          <img className="team-coin team-logo anim-coin" src={coin(m.team)} width={96} height={96} alt="" />
          <div className="result-line anim-pop d1"><b>{m.from}</b> فريقه الحقيقي: <b>{TEAM[m.team]}</b></div>
          <div className="muted anim-rise d2">احفظها في بالك. سكّر الرسالة عشان ينتقل الدور.</div>
          <button className="btn anim-rise d3" onClick={() => emit("op:ack")}>سكّرت الرسالة ←</button>
        </>
      )}
      <div className="muted">دور <b style={{ color: "var(--sand)" }}>{t.currentName}</b></div>
    </>
  );
}

// مواجهة — you + the holder share the same screen; BOTH confirm before the turn moves on
function SharedScreen({ v }: { v: View }) {
  const s = v.sharedResult!;
  return (
    <>
      <div className="op-title anim-pop">مواجهة</div>
      <SudfaPanel withName={s.with} text={s.text} acked={!!s.youAcked} />
    </>
  );
}

function SudfaPanel({ withName, text, acked }: { withName: string; text?: string; acked: boolean }) {
  return (
    <>
      <div className="share-note anim-rise">انت و <b>{withName}</b> تشوفون نفس الشاشة</div>
      {text && <div className="result-line anim-pop d1">{text}</div>}
      {acked ? (
        <div className="muted anim-rise">✓ اعتمدت — بانتظار <b>{withName}</b> يعتمد عشان ينتقل الدور<Dots /></div>
      ) : (
        <button className="btn anim-rise d2" onClick={() => emit("op:ack")}>اعتمدت ✓</button>
      )}
    </>
  );
}
