// Narrated walkthrough: 5 real socket clients against the LIVE server (3001).
// Prints what each player sees at every phase, with a real random deal.
import { io, Socket } from "socket.io-client";
import type { View } from "../shared/protocol";

const URL = process.env.GAME_URL || "http://localhost:3001"; // GAME_URL=https://… to test a remote/tunneled server
const NAMES = ["راشد", "سعد", "نورة", "فهد", "ريم"];
const views: (View | null)[] = [null, null, null, null, null];
const sockets: Socket[] = [];
const T = (t?: string) => (t === "agents" ? "العملاء" : "الجماعة");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(pred: () => boolean, what: string, ms = 10000) {
  const t0 = Date.now();
  while (!pred()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(40); }
}
const V = (i: number) => views[i]!;

function mk(i: number): Promise<void> {
  const s = io(URL, { transports: ["websocket"] });
  sockets.push(s);
  s.on("view", (v: View) => { views[i] = v; });
  return new Promise((res) => s.on("connect", () => res()));
}

async function main() {
  await mk(0);
  const code: string = await new Promise((res) =>
    sockets[0].emit("host:create", { name: NAMES[0] }, (r: { code: string }) => res(r.code)));
  console.log(`\n═══ اللوبي ═══`);
  console.log(`راشد (المضيف) أنشأ غرفة — الكود: ${code}`);
  for (let i = 1; i < 5; i++) {
    await mk(i);
    await new Promise((res) => sockets[i].emit("room:join", { code, name: NAMES[i] }, () => res(null)));
    console.log(`${NAMES[i]} كتب اسمه ودخل بالكود (${i + 1}/5) — صفّه يطلع عند الكل فورًا`);
  }
  await waitFor(() => V(0)?.players.length === 5 && !!V(0).canStart, "lobby full");
  console.log(`اكتملوا ٥ → «اللعبة لـ ٥ لاعبين · ٣ جماعة · ٢ عملاء» وزر «ابدأ اللعبة» صار للمضيف بس`);

  sockets[0].emit("host:start");
  await waitFor(() => views.every((v) => v?.phase === "assignments"), "assignments");
  console.log(`\n═══ التعيينات — كلٌ على شاشته الخاصة ═══`);
  console.log(`(الكل يشوف «انطلقت الجولة» أول، ثم يضغط «اعرض فريقي» بوقته)`);
  for (let i = 0; i < 5; i++) {
    const v = V(i);
    const m = v.teammates;
    console.log(`- شاشة ${NAMES[i]}: شعار + «${T(v.myTeam)}»${m ? ` · ${m.length === 1 ? "العميل اللي معه" : "العملاء اللي معه"}: ${m.length ? m.join("، ") : "(لحاله)"}` : ""}`);
  }
  for (let i = 0; i < 5; i++) {
    sockets[i].emit("assign:ready");
    if (i === 2) {
      await waitFor(() => (V(0).readyCount ?? 0) >= 3, "3 ready");
      console.log(`(٣ كمّلوا → شاشة الانتظار تعلّم «كمّل ✓» عليهم و«يطالع فريقه...» على ${NAMES[3]} و${NAMES[4]})`);
    }
  }
  await waitFor(() => views.every((v) => v?.phase === "opsIntro"), "opsIntro");
  console.log(`\n═══ شاشة «مرحلة العمليات» ═══`);
  console.log(`الكل يقرأ الشرح — زر «ابدأ العمليات ←» عند راشد بس. ضغطه.`);
  sockets[0].emit("host:startOperations");
  await waitFor(() => views.every((v) => v?.phase === "operations"), "operations");

  console.log(`\n═══ العمليات — واحد واحد، بترتيب عشوائي ═══`);
  let guard = 0;
  while (V(0).phase === "operations" && guard++ < 40) {
    const t = V(0).turn!;
    await waitFor(() => views.some((v) => v?.phase !== "operations" || (v.turn?.mine && v.turn.index === t.index)), "active view");
    if (V(0).phase !== "operations") break;
    const active = views.findIndex((v) => v?.turn?.mine && v.turn.index === t.index);
    await waitFor(() => !!V(active)?.myCard, "myCard");
    const c = V(active).myCard!;
    console.log(`\nالدور ${t.index + 1}/5 — ${t.currentName}. الباقين يشوفون: «دور ${t.currentName} الحين» وتحتها «${t.publicLabel}» (بالهوفر يطلع شرحها)`);
    console.log(`  ${NAMES[active]} ضغط «افتح العملية» وقرأ سرًّا: «${c.body}»`);
    if (c.needsPick) {
      let target = Math.floor(Math.random() * 5);
      while (target === active) target = Math.floor(Math.random() * 5);
      sockets[active].emit("op:pick", { targetSeat: target });
      if (c.type === "sudfa") {
        await waitFor(() => !!V(target)?.sharedResult, "shared screen");
        console.log(`  اختار ${NAMES[target]} → الطاولة تشوف إنه اختاره. عند الاثنين طلعت نفس الشاشة: «${V(target).sharedResult!.text}»`);
        sockets[active].emit("op:ack");
        sockets[target].emit("op:ack");
        console.log(`  الاثنين ضغطوا «اعتمدت ✓» → انتقل الدور`);
      } else {
        await waitFor(() => !!V(target)?.incomingMessage, "incoming msg");
        const m = V(target).incomingMessage!;
        console.log(`  اختار ${NAMES[target]} → وصلت ${NAMES[target]} رسالة سرّية. فتحها: «${m.from} فريقه الحقيقي: ${T(m.team)}» — سكّرها فانتقل الدور`);
        sockets[target].emit("op:ack");
      }
    } else {
      sockets[active].emit("op:done");
      console.log(`  ضغط «خلّصت دوري ✓» → انتقل الدور`);
    }
    await waitFor(() => V(0).phase !== "operations" || V(0).turn!.index > t.index, "advance");
  }

  await waitFor(() => views.every((v) => v?.phase === "discussion"), "discussion");
  console.log(`\n═══ المجلس المفتوح ═══`);
  V(0).board!.forEach((b) => console.log(`- ${b.name}: ${b.publicLabel}`));
  console.log(`(هنا تتناقشون بالصوت. من القائمة يقدر أي أحد «اعرض فريقي» يراجع فريقه سرًّا)`);
  console.log(`راشد ضغط «ابدأوا التصويت»`);
  sockets[0].emit("host:startVoting");
  await waitFor(() => views.every((v) => v?.phase === "voting"), "voting");

  console.log(`\n═══ التصويت — سرّي، بنفس الوقت ═══`);
  const votes: number[] = [];
  for (let i = 0; i < 5; i++) {
    let target = i > 0 && Math.random() < 0.6 ? votes[0] : Math.floor(Math.random() * 5);
    if (target === i) target = (i + 1) % 5;
    votes.push(target);
    sockets[i].emit("vote:cast", { targetSeat: target });
    console.log(`- ${NAMES[i]} صوّت سرًّا على ${NAMES[target]} — الباقين يشوفون العداد بس`);
  }
  await waitFor(() => (V(0).votedCount ?? 0) >= 5, "all voted");
  console.log(`صوّتوا 5/5 → طلع لراشد زر «اكشف النتيجة». ضغطه.`);
  sockets[0].emit("host:showResults");
  await waitFor(() => views.every((v) => v?.phase === "results"), "results");

  const r = V(0).result!;
  console.log(`\n═══ النتيجة — تلعب نفسها عند الخمسة بنفس اللحظة ═══`);
  if (r.jailedName) {
    const jr = r.rows.find((x) => x.name === r.jailedName)!;
    console.log(`يطلع الاسم: «${r.jailedName}» → ختم «تم القبض» شفاف فوقه → العملة الكبيرة تدور بالنص وتبطّئ لين تهبط على وجه ${T(jr.team)} → «كان من ${T(jr.team)}!» → الاسم يصغر لفوق`);
  } else {
    console.log(`تعادل التصويت → «ما أحد انسجن» (التعادل يخدم العملاء)`);
  }
  console.log(r.winningTeam === "none" ? `ثم: الانتحاري حرق الجولة على الكل` : `ثم شعار الفريق: «فازت ${T(r.winningTeam)}»`);
  console.log(`الفايزين (يطلعون واحد واحد):`);
  r.rows.filter((x) => x.won).forEach((x) => console.log(`  - ${x.name} — ${T(x.team)} · ${x.cardLabel}${x.reason ? " — " + x.reason : ""}`));
  console.log(`الخسرانين (بعدهم واحد واحد):`);
  r.rows.filter((x) => !x.won).forEach((x) => console.log(`  - ${x.name} — ${T(x.team)} · ${x.cardLabel}${x.reason ? " — " + x.reason : ""}`));
  console.log(`الأصوات: ` + r.tally.map((x) => `${x.name}=${x.votes}`).join("، "));
  console.log(`\nعند راشد: «جولة جديدة» أو «للوبي». وفي أي وقت: قائمة الملف ← «إعادة اللعبة» بتأكيد.`);

  sockets.forEach((s) => s.close());
  await sleep(300);
  console.log(`(الخمسة انفصلوا → الغرفة انحذفت تلقائيًا من السيرفر)`);
  process.exit(0);
}
main().catch((e) => { console.error("FAIL:", e.message); sockets.forEach((s) => s.close()); process.exit(1); });
