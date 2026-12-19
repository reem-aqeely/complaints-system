// =====================================================================
// AI analysis template (rule-based). Produces the same sections as the
// AI engine from the facts returned by public.ai_case_context().
// Shared by the `ai-similar` Edge Function (fallback when Gemini is not
// configured or fails) and by the browser (fallback when the function
// itself cannot be reached), so the analysis is always available.
// Plain JavaScript on purpose: it runs in Deno and in the Vite bundle.
// =====================================================================

/** Fill gaps so the template works even with partial data */
export function normalizeContext(c = {}) {
  const name = (x) => ({ ar: x?.ar ?? x?.name_ar ?? "—", en: x?.en ?? x?.name_en ?? x?.ar ?? "—" });
  const kase = (x = {}) => ({
    ref_no: "—", title: "", description: "", status: "submitted", priority: "normal", days_open: 0,
    closed_at: null, provider_response: null, satisfaction_rating: null, resubmitted_count: 0,
    recommendation: null, decision: null, actions: [],
    ...x,
    provider: name(x.provider), category: name(x.category), info_requests: x.info_requests || [],
  });
  const s = c.similarity || {};
  const p = c.provider_pattern || {};
  return {
    current: kase(c.current),
    similar: kase(c.similar),
    similarity: {
      score: s.score ?? 0, text_score: s.text_score ?? 0, same_provider: !!s.same_provider,
      same_category: !!s.same_category, days_apart: s.days_apart ?? 0, shared_terms: s.shared_terms || [],
    },
    provider_pattern: {
      provider_total_180: 0, same_category_90: 0, same_category_prev_90: 0, open_now: 0, decided_365: 0,
      upheld_rate: null, avg_days_to_close: null, avg_rating: null, top_categories: [], monthly_same_category: [],
      ...p,
    },
  };
}

const STATUS = {
  submitted: { ar: "بانتظار الفرز", en: "awaiting screening" },
  returned: { ar: "معادة للاستكمال", en: "returned for completion" },
  rejected: { ar: "مرفوضة", en: "rejected" },
  in_study: { ar: "قيد الدراسة", en: "under study" },
  pending_committee: { ar: "لدى اللجنة", en: "with the committee" },
  in_execution: { ar: "قيد تنفيذ القرار", en: "in execution" },
  closed: { ar: "مغلقة", en: "closed" },
};
const OUTCOME = {
  upheld: { ar: "قُبلت الشكوى", en: "upheld" },
  partially_upheld: { ar: "قُبلت جزئياً", en: "partially upheld" },
  not_upheld: { ar: "لم تُقبل", en: "not upheld" },
};
const TARGET = {
  provider: { ar: "مقدم الخدمة", en: "the provider" },
  department: { ar: "إدارة داخلية", en: "an internal department" },
  complainant: { ar: "المستفيد", en: "the complainant" },
};

// Category-specific investigation hints (keyed by the English category name)
const HINTS = {
  "Billing dispute": {
    ar: ["طلب كشف الاستخدام التفصيلي", "اطلب من مقدم الخدمة كشف الاستخدام والرسوم للفترة المعترض عليها، وقارنه بالفاتورة."],
    en: ["Request the detailed usage log", "Ask the provider for the itemised usage and charges for the disputed period and compare them with the bill."],
  },
  "Unauthorized subscription": {
    ar: ["التحقق من إثبات الموافقة", "اطلب سجل تفعيل الخدمة ووسيلة الاشتراك وما يثبت موافقة المستفيد المسبقة."],
    en: ["Verify proof of consent", "Request the activation log, the subscription channel and evidence of the beneficiary's prior consent."],
  },
  "Contracts & cancellation": {
    ar: ["مراجعة العقد وإشعارات التجديد", "اطلب نسخة العقد وأي إشعار بالتجديد أو تعديل الشروط أُرسل للمستفيد."],
    en: ["Review the contract and renewal notices", "Request the contract and any renewal or change-of-terms notice sent to the beneficiary."],
  },
  "Poor network coverage": {
    ar: ["طلب قياس ميداني", "استعن بإدارة قياس جودة الخدمة لقياس مستوى الإشارة في الموقع."],
    en: ["Request a field measurement", "Ask the Quality of Service department to measure signal levels at the location."],
  },
  "Number portability": {
    ar: ["تتبّع طلب النقل", "اطلب من مقدمي الخدمة سجل طلب النقل وأسباب الرفض أو التأخير، واستعن بإدارة الترقيم عند الحاجة."],
    en: ["Trace the porting request", "Request the porting log and the reasons for rejection or delay from both providers; consult Numbering if needed."],
  },
  "Poor customer service": {
    ar: ["مراجعة سجل البلاغات", "اطلب سجل بلاغات المستفيد وتواريخ إغلاقها وما تم من معالجة."],
    en: ["Review the ticket history", "Request the beneficiary's ticket history, closure dates and the actions taken."],
  },
  "Slow internet speed": {
    ar: ["طلب قياسات السرعة", "اطلب قياسات السرعة من مقدم الخدمة واستعن بإدارة قياس جودة الخدمة للتحقق من الحد الأدنى المضمون."],
    en: ["Request speed measurements", "Request speed measurements from the provider and ask Quality of Service to check the guaranteed minimum."],
  },
  "Service outage": {
    ar: ["تحديد مدة الانقطاع", "اطلب سجل الأعطال ومواعيد الزيارات الفنية لتحديد مدة الانقطاع واستحقاق التعويض."],
    en: ["Establish the outage duration", "Request the fault log and technician visit records to establish the outage duration and any compensation due."],
  },
};

const trim = (s, n = 140) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const stop = (s) => (/[.!?؟…]$/.test(s.trim()) ? s.trim() : s.trim() + ".");
// Arabic counted nouns: 1 → singular, 2 → dual, 3-10 → plural, 11+ → singular accusative
function countAr(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
const daysAr = (n) => countAr(n, "يوم واحد", "يومين", "أيام", "يوماً");
const daysEn = (n) => `${n} day${n === 1 ? "" : "s"}`;

export function builtinAnalysis(raw, lang) {
  const c = normalizeContext(raw);
  const ar = lang === "ar";
  const L = (x) => (x ? x[lang] : "");
  const cur = c.current, sim = c.similar, s = c.similarity, p = c.provider_pattern;
  const outcome = sim.decision ? L(OUTCOME[sim.decision.outcome]) : null;

  // --- summary
  const relation = s.same_provider && s.same_category
    ? (ar ? "ضد مقدم الخدمة نفسه وفي التصنيف نفسه" : "against the same provider and in the same category")
    : s.same_category
    ? (ar ? "في التصنيف نفسه لدى مقدم خدمة آخر" : "in the same category with a different provider")
    : (ar ? "ضد مقدم الخدمة نفسه في تصنيف مختلف" : "against the same provider in a different category");
  const summary = ar
    ? `تتشابه الشكوى ${cur.ref_no} مع الشكوى ${sim.ref_no} بنسبة ${s.score}% ${relation}. ${outcome ? `صدر في الشكوى السابقة قرار (${outcome})، ويمكن الاستفادة منه لتوحيد المعالجة إذا تطابقت الوقائع.` : `الشكوى السابقة ${L(STATUS[sim.status])} ولم يصدر فيها قرار بعد.`}`
    : `${cur.ref_no} is ${s.score}% similar to ${sim.ref_no}, ${relation}. ${outcome ? `The earlier complaint was decided (${outcome}), which can guide a consistent handling if the facts match.` : `The earlier complaint is ${L(STATUS[sim.status])} with no decision yet.`}`;

  // --- similarities
  const similarities = [];
  if (s.same_provider) similarities.push(ar ? `الشكويان ضد ${L(cur.provider)}.` : `Both complaints are against ${L(cur.provider)}.`);
  if (s.same_category) similarities.push(ar ? `الشكويان في تصنيف «${L(cur.category)}».` : `Both concern “${L(cur.category)}”.`);
  if (s.shared_terms?.length) similarities.push(ar ? `تشترك الشكويان في مفردات جوهرية مثل: ${s.shared_terms.slice(0, 6).join("، ")}.` : `They share key terms such as: ${s.shared_terms.slice(0, 6).join(", ")}.`);
  if (s.days_apart <= 90) similarities.push(ar ? `الفارق الزمني بين تقديمهما ${daysAr(s.days_apart)}.` : `They were filed ${daysEn(s.days_apart)} apart.`);
  if (cur.provider_response && sim.provider_response) similarities.push(ar ? "في الحالتين ردّ مقدم الخدمة على المستفيد قبل رفع الشكوى للهيئة دون معالجة." : "In both cases the provider responded before escalation but did not resolve the issue.");
  if (!similarities.length) similarities.push(ar ? "التشابه محدود ويقتصر على مؤشرات عامة." : "The overlap is limited to general indicators.");

  // --- differences
  const differences = [];
  if (!s.same_provider) differences.push(ar ? `مقدم الخدمة مختلف: ${L(cur.provider)} مقابل ${L(sim.provider)}.` : `Different providers: ${L(cur.provider)} vs ${L(sim.provider)}.`);
  if (!s.same_category) differences.push(ar ? `التصنيف مختلف: «${L(cur.category)}» مقابل «${L(sim.category)}».` : `Different categories: “${L(cur.category)}” vs “${L(sim.category)}”.`);
  if (cur.status !== sim.status) differences.push(ar ? `الشكوى الحالية ${L(STATUS[cur.status])} بينما السابقة ${L(STATUS[sim.status])}.` : `The current complaint is ${L(STATUS[cur.status])}; the earlier one is ${L(STATUS[sim.status])}.`);
  if (cur.priority !== sim.priority && cur.priority === "high" || cur.priority === "urgent") differences.push(ar ? "أولوية الشكوى الحالية أعلى، ما يستدعي معالجة أسرع." : "The current complaint has a higher priority and needs faster handling.");
  if (s.text_score < 40) differences.push(ar ? "تفاصيل الوقائع المذكورة في النصين متباينة، فتحقق من تطابق الظروف قبل الاستناد إلى السابقة." : "The facts described differ; check that the circumstances match before relying on the precedent.");
  if (sim.info_requests.length && !cur.info_requests.length) differences.push(ar ? `طُلبت إيضاحات في الشكوى السابقة (${sim.info_requests.length}) ولم تُطلب إيضاحات بعد في الحالية.` : `Clarifications were requested in the earlier case (${sim.info_requests.length}); none yet in the current one.`);
  if (!differences.length) differences.push(ar ? "لا توجد فروق جوهرية ظاهرة في البيانات المتاحة." : "No material differences are visible in the available data.");

  // --- previous handling
  const sentences = [];
  if (sim.info_requests.length) {
    const asked = sim.info_requests.map((r) => L(TARGET[r.target])).filter((v, i, a) => a.indexOf(v) === i).join(ar ? " و" : " and ");
    sentences.push(ar ? `طُلبت إيضاحات من ${asked}.` : `Clarifications were requested from ${asked}.`);
  }
  if (sim.recommendation) sentences.push(ar ? `نتائج الدراسة: ${stop(trim(sim.recommendation.findings, 110))}` : `Study findings: ${stop(trim(sim.recommendation.findings, 110))}`);
  if (sim.decision && !sim.recommendation) sentences.push(ar ? `القرار: ${stop(trim(sim.decision.decision_text, 110))}` : `Decision: ${stop(trim(sim.decision.decision_text, 110))}`);
  sentences.push(sim.closed_at
    ? (ar ? `أُغلقت بعد ${daysAr(sim.days_open)}${sim.satisfaction_rating ? ` وقيّمها المستفيد ${sim.satisfaction_rating} من 5` : ""}.` : `It closed after ${daysEn(sim.days_open)}${sim.satisfaction_rating ? ` with a ${sim.satisfaction_rating}/5 rating from the beneficiary` : ""}.`)
    : (ar ? `ولا تزال ${L(STATUS[sim.status])} منذ ${daysAr(sim.days_open)}.` : `It has been ${L(STATUS[sim.status])} for ${daysEn(sim.days_open)}.`));
  const previous_handling = (ar ? `الشكوى ${sim.ref_no}: ` : `${sim.ref_no}: `) + sentences.join(" ");

  // --- provider patterns
  const trend = p.same_category_90 - p.same_category_prev_90;
  const provider_patterns = [
    ar
      ? `عدد شكاوى «${L(cur.category)}» ضد ${L(cur.provider)} خلال آخر 90 يوماً: ${p.same_category_90} (مقابل ${p.same_category_prev_90} في الـ90 يوماً السابقة)${trend > 0 ? "، أي باتجاه تصاعدي" : ""}.`
      : `${p.same_category_90} “${L(cur.category)}” complaint${p.same_category_90 === 1 ? "" : "s"} against ${L(cur.provider)} in the last 90 days (previous 90 days: ${p.same_category_prev_90})${trend > 0 ? ", an upward trend" : ""}.`,
  ];
  if (p.upheld_rate !== null && p.decided_365) provider_patterns.push(ar ? `نسبة الشكاوى المقبولة كلياً أو جزئياً ضد مقدم الخدمة خلال عام: ${p.upheld_rate}% (من ${countAr(p.decided_365, "قرار واحد", "قرارين", "قرارات", "قراراً")}).` : `${p.upheld_rate}% of the ${p.decided_365} decision${p.decided_365 === 1 ? "" : "s"} on this provider in the past year were upheld in full or in part.`);
  if (p.avg_days_to_close !== null) provider_patterns.push(ar ? `متوسط مدة إغلاق شكاواه ${p.avg_days_to_close} يوم${p.avg_rating ? `، ومتوسط رضا المستفيدين ${p.avg_rating}/5` : ""}.` : `Its complaints take ${p.avg_days_to_close} days to close on average${p.avg_rating ? `, with an average satisfaction of ${p.avg_rating}/5` : ""}.`);
  if (p.top_categories?.length) provider_patterns.push(ar ? `أكثر التصنيفات تكراراً: ${p.top_categories.map((t) => `${t.name_ar} (${t.count})`).join("، ")}.` : `Most frequent categories: ${p.top_categories.map((t) => `${t.name_en} (${t.count})`).join(", ")}.`);

  // --- systemic risk
  const level = p.same_category_90 >= 5 || (p.same_category_90 >= 3 && trend > 0) ? "high" : p.same_category_90 >= 3 ? "medium" : "low";
  const systemic_risk = {
    level,
    reason: level === "high"
      ? (ar ? "تكرار الشكاوى المماثلة لدى مقدم الخدمة يشير إلى مشكلة أوسع من حالة فردية تستدعي مراجعة على مستوى القطاع." : "Repeated similar complaints suggest an issue wider than one beneficiary that merits a sector-level review.")
      : level === "medium"
      ? (ar ? "يوجد تكرار ملحوظ يستدعي المتابعة إن استمر." : "There is noticeable repetition worth monitoring if it continues.")
      : (ar ? "لا تشير البيانات الحالية إلى نمط متكرر." : "Current data does not indicate a recurring pattern."),
  };

  // --- recommendations
  const recommendations = [];
  const hint = HINTS[cur.category.en];
  if (hint) recommendations.push({ title: hint[lang][0], detail: hint[lang][1] });
  const providerAsk = sim.info_requests.find((r) => r.target === "provider");
  if (providerAsk) recommendations.push({
    title: ar ? "طلب الأدلة نفسها من مقدم الخدمة" : "Ask the provider for the same evidence",
    detail: ar ? `استُخدم في ${sim.ref_no} طلب: «${trim(providerAsk.question, 110)}».` : `${sim.ref_no} relied on this request: “${trim(providerAsk.question, 110)}”.`,
  });
  if (sim.decision) recommendations.push({
    title: ar ? "الاتساق مع القرار السابق" : "Stay consistent with the precedent",
    detail: ar ? `راجع قرار ${sim.ref_no} (${outcome}) وطبّق المعالجة ذاتها إن تطابقت الوقائع، أو وثّق سبب الاختلاف.` : `Review the ${sim.ref_no} decision (${outcome}); apply the same handling if the facts match, or document why not.`,
  });
  if (level !== "low") recommendations.push({
    title: ar ? "رفع النمط المتكرر للمشرف" : "Escalate the recurring pattern",
    detail: ar ? "أشِر في التوصية إلى تكرار الشكاوى ليُنظر في معالجة شاملة لدى مقدم الخدمة." : "Mention the repetition in the recommendation so a provider-wide remedy can be considered.",
  });
  recommendations.push({
    title: ar ? "التحقق من تواصل المستفيد مع مقدم الخدمة" : "Verify the first-contact record",
    detail: ar ? "تأكد من رقم بلاغ مقدم الخدمة ورده قبل رفع الشكوى للهيئة." : "Confirm the provider ticket number and the provider's response before the escalation.",
  });

  return {
    summary, similarities: similarities.slice(0, 3), differences: differences.slice(0, 3), previous_handling,
    provider_patterns: provider_patterns.slice(0, 2), recommendations: recommendations.slice(0, 3), systemic_risk,
  };
}
