-- =====================================================================
-- Seed data (FICTIONAL — for development, testing and demonstration)
-- All people and complaints below are invented, as allowed by the
-- assignment ("يجوز استخدام بيانات تجريبية وافتراضية"). Service provider
-- names are the real licensed telecom operators, used as reference data
-- only: every complaint, decision and figure about them is fictional.
--
-- Demo accounts — password for all: Demo@12345
--   admin@demo.test                 System administrator
--   supervisor@demo.test            Complaints supervisor (screening & distribution)
--   researcher.billing@demo.test    Researcher — Billing & Contracts team
--   researcher.mobile@demo.test     Researcher — Mobile Services team
--   researcher.fixed@demo.test      Researcher — Fixed & Internet team
--   researcher.tech@demo.test       Researcher — Technology & Space team
--   committee@demo.test             Committee secretary (final decisions)
--   legal@demo.test                 Internal department — Legal Affairs
--   qos@demo.test                   Internal department — Quality of Service
--   provider.stc@demo.test          Provider representative — stc
--   provider.mobily@demo.test       Provider representative — Mobily
--   beneficiary@demo.test           Citizen complainant (also Nafath ID 1012345678)
--   visitor@demo.test               Visitor complainant
--
-- Simulated Nafath identities (log in with "Nafath" using these IDs):
--   1012345678, 1098765432, 1056781234, 2123456789, 2198765432
-- =====================================================================

-- Helper: create a confirmed email/password user and return its id (idempotent)
create or replace function pg_temp.mk_user(p_email text, p_name text, p_role public.user_role,
  p_team uuid default null, p_dept uuid default null, p_provider uuid default null,
  p_btype public.beneficiary_type default null, p_idtype public.id_type default null,
  p_idnum text default null, p_phone text default null, p_nat text default null)
returns uuid language plpgsql as $$
declare uid uuid;
begin
  select id into uid from auth.users where email = p_email;
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', p_email,
      extensions.crypt('Demo@12345', extensions.gen_salt('bf')), now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'auth_method', 'seed'),
      jsonb_build_object('full_name', p_name), now() - interval '200 days', now(),
      '', '', '', '', '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text,
      jsonb_build_object('sub', uid::text, 'email', p_email, 'email_verified', true),
      'email', now(), now(), now());
  end if;
  update public.profiles set
    full_name = p_name, role = p_role, team_id = p_team, department_id = p_dept, provider_id = p_provider,
    beneficiary_type = p_btype, id_type = p_idtype, id_number = p_idnum, phone = p_phone, nationality = p_nat,
    email = p_email, created_at = now() - interval '200 days'
  where id = uid;
  return uid;
end $$;

-- BEGIN demo_text ------------------------------------------------------
-- Varied, realistic demo wording so that similarity analysis has real
-- text to compare. p_kind: desc (ar|en), find / rec (ar, upheld wording).
create or replace function pg_temp.demo_text(p_cat text, p_kind text, p_n integer, p_lang text default 'ar')
returns text language plpgsql immutable as $$
declare arr text[];
begin
  arr := case p_kind || ':' || p_lang || ':' || p_cat
    -- ------------------------------------------------ descriptions (ar)
    when 'desc:ar:Billing dispute' then array[
      'صدرت فاتورتي الشهرية بمبلغ يفوق المعتاد بثلاثة أضعاف، وتضمنت رسوم استخدام بيانات إضافية لم أستهلكها. طلبت من مقدم الخدمة كشف الاستخدام التفصيلي ولم يتم تزويدي به.',
      'أُضيفت رسوم تجوال دولي على فاتورتي رغم أنني لم أسافر خارج المملكة خلال فترة الفوترة، ورفض مقدم الخدمة إلغاء الرسوم دون تقديم ما يثبت الاستخدام.',
      'احتسب مقدم الخدمة رسوم باقة أعلى من الباقة المشترك بها منذ شهرين، وعند المراجعة أفادوا بأن الترقية تمت بطلب مني وهذا غير صحيح.',
      'خُصم مبلغ الفاتورة مرتين من بطاقتي البنكية للشهر نفسه، ولم يُعد مقدم الخدمة المبلغ المكرر رغم مرور أكثر من ثلاثين يوماً على البلاغ.']
    when 'desc:ar:Unauthorized subscription' then array[
      'فوجئت بخصم أسبوعي من رصيدي مقابل خدمة محتوى ترفيهي لم أشترك بها، ولم تصلني أي رسالة تأكيد للاشتراك.',
      'فُعّلت خدمة نغمة الانتظار على خطي دون طلب مني، وتُخصم رسوم شهرية منذ ثلاثة أشهر.',
      'اشترك خطي في خدمة رسائل مسابقات دون موافقتي، وعند طلب الإلغاء أُلغيت الخدمة لكن لم تُسترد المبالغ المخصومة.',
      'أُضيفت إلى فاتورتي باقة تخزين سحابي لم أطلبها، وأفاد مقدم الخدمة بأنها فُعّلت عبر رابط في رسالة نصية لم أضغط عليه.']
    when 'desc:ar:Contracts & cancellation' then array[
      'طلبت إلغاء الخط بعد انتهاء مدة العقد، لكن مقدم الخدمة فرض رسوم إنهاء مبكر بحجة تجديد العقد تلقائياً دون إشعاري.',
      'قدمت طلب إلغاء خدمة الإنترنت المنزلي منذ شهر ولا تزال الفواتير تصدر، ويطلب مقدم الخدمة مراجعة الفرع رغم إتمام الطلب إلكترونياً.',
      'تغيرت شروط العقد ورُفعت قيمة الاشتراك الشهري دون موافقتي، وعند طلب الإلغاء طُلب مني سداد قيمة الجهاز المتبقية كاملة.',
      'وعدني مندوب المبيعات بخصم دائم على الباقة عند التعاقد، ولم يظهر الخصم في الفواتير، ويرفض مقدم الخدمة الاعتراف بالعرض.']
    when 'desc:ar:Poor network coverage' then array[
      'ضعف شديد في تغطية الجوال داخل المنزل منذ أكثر من شهر، والمكالمات تنقطع باستمرار، وأفاد مقدم الخدمة بأن الشبكة تعمل بشكل طبيعي.',
      'لا تتوفر تغطية شبكة الجيل الخامس في الحي رغم أن الباقة المشترك بها تتضمنها، وتنخفض الإشارة إلى الجيل الثالث معظم اليوم.',
      'انقطاع متكرر للتغطية على الطريق السريع بين المدينتين لمسافة تتجاوز عشرين كيلومتراً، ولا يمكن إجراء مكالمات الطوارئ.',
      'التغطية داخل مقر عملي في البرج التجاري شبه معدومة منذ تشغيل المبنى الجديد المجاور، وأُغلق البلاغ دون معالجة.']
    when 'desc:ar:Number portability' then array[
      'طلبت نقل رقمي إلى مقدم خدمة آخر منذ عشرة أيام ولم يتم النقل، ويفيد المقدم الحالي بوجود مديونية غير صحيحة على الخط.',
      'رُفض طلب نقل الرقم بحجة عدم تطابق البيانات رغم تطابق الهوية واسم المشترك، وتكرر الرفض ثلاث مرات.',
      'انقطعت الخدمة عن رقمي أثناء عملية النقل لأكثر من أربعة أيام، ولم أتمكن من استقبال رموز التحقق البنكية.',
      'بعد إتمام نقل الرقم استمر مقدم الخدمة السابق في إصدار فواتير على الخط المنقول.']
    when 'desc:ar:Poor customer service' then array[
      'تواصلت مع خدمة العملاء أكثر من خمس مرات بشأن مشكلة في الخط، وفي كل مرة يُغلق البلاغ دون حل أو تواصل معي.',
      'تعامل موظف الفرع بأسلوب غير لائق ورفض استلام طلبي، ولم أحصل على رقم بلاغ.',
      'مدة الانتظار في مركز الاتصال تتجاوز ساعة في كل مرة، ولا تتوفر قناة بديلة لمتابعة البلاغ.',
      'وُعدت بمعاودة الاتصال خلال 48 ساعة لحل مشكلة في الفاتورة، ولم يتواصل معي أحد رغم مرور أسبوعين.']
    when 'desc:ar:Slow internet speed' then array[
      'السرعة الفعلية لخدمة الألياف البصرية لا تتجاوز 20% من سرعة الباقة المشترك بها حسب قياسات متعددة خلال ثلاثة أسابيع.',
      'بطء شديد في الإنترنت المنزلي خلال ساعات المساء، وأفاد مقدم الخدمة بأن الضغط على الشبكة طبيعي.',
      'سرعة الإنترنت عبر الجوال في منطقتي منخفضة جداً منذ شهرين ولا تكفي لاستخدام التطبيقات الأساسية.',
      'أُغلق بلاغ بطء الإنترنت بعد زيارة الفني دون أي تحسن في السرعة، وتكرر ذلك مرتين.']
    when 'desc:ar:Service outage' then array[
      'انقطعت خدمة الإنترنت المنزلي بالكامل منذ خمسة أيام، ولم يحضر الفني رغم تحديد موعدين.',
      'انقطاع متكرر لخدمة الاتصال يومياً لعدة ساعات منذ أسبوعين دون إشعار مسبق من مقدم الخدمة.',
      'تعطلت خدمة الهاتف الثابت والإنترنت بعد أعمال حفر في الحي، ولم يتم الإصلاح رغم مرور عشرة أيام.',
      'انقطعت خدمة البيانات عن الخط بعد تحديث الشريحة، ويفيد مقدم الخدمة بأن الخط يعمل بشكل طبيعي.']
    -- ------------------------------------------------ descriptions (en)
    when 'desc:en:Billing dispute' then array[
      'My monthly bill was three times the usual amount and included extra data charges I never used. The provider has not shared the detailed usage report I asked for.',
      'International roaming charges were added to my bill although I did not leave the Kingdom during the billing period. The provider refuses to remove them without proof of usage.']
    when 'desc:en:Unauthorized subscription' then array[
      'A weekly charge for an entertainment content service I never subscribed to is being deducted from my balance, with no confirmation message ever sent.',
      'A paid add-on was activated on my line without my consent. It was cancelled after I complained, but the deducted amounts were not refunded.']
    when 'desc:en:Contracts & cancellation' then array[
      'I cancelled my line after the contract ended, but the provider charged an early termination fee, claiming the contract had renewed automatically without notice.',
      'I requested cancellation of my home internet a month ago and bills are still being issued. The provider insists I visit a branch even though I cancelled online.']
    when 'desc:en:Poor network coverage' then array[
      'Mobile coverage inside my home has been very weak for over a month and calls keep dropping. The provider says the network is working normally.',
      'There is no 5G coverage in my neighbourhood although my plan includes it; the signal drops to 3G most of the day.']
    when 'desc:en:Number portability' then array[
      'I asked to port my number to another provider ten days ago and it has not happened. The current provider claims an outstanding balance that is not correct.',
      'My number had no service for four days during the porting process and I could not receive bank verification codes.']
    when 'desc:en:Poor customer service' then array[
      'I contacted customer care more than five times about a fault on my line. Each time the ticket was closed without a fix or a call back.',
      'Waiting time at the call centre exceeds an hour every time and there is no other channel to follow up on my ticket.']
    when 'desc:en:Slow internet speed' then array[
      'Measured fibre speed never exceeds 20% of the subscribed package over three weeks of repeated speed tests.',
      'Home internet becomes extremely slow every evening and the provider says network congestion is normal.']
    when 'desc:en:Service outage' then array[
      'My home internet has been completely down for five days and the technician did not come to either of the two scheduled visits.',
      'Data service stopped working after a SIM replacement; the provider says the line works normally.']
    -- ------------------------------------------------ study findings (upheld)
    when 'find:ar:Billing dispute' then array['تبيّن من كشف الاستخدام أن الرسوم المعترض عليها لا تستند إلى استخدام فعلي، ولم يقدم مقدم الخدمة ما يثبت صحتها.']
    when 'find:ar:Unauthorized subscription' then array['لم يقدم مقدم الخدمة ما يثبت موافقة المستفيد المسبقة على الاشتراك وفق ضوابط الهيئة.']
    when 'find:ar:Contracts & cancellation' then array['شروط العقد لا تجيز الرسوم المفروضة، ولم يُشعَر المستفيد بالتجديد أو التعديل وفق الضوابط.']
    when 'find:ar:Poor network coverage' then array['أثبتت القياسات الميدانية أن مستوى الإشارة في الموقع أقل من الحد الأدنى المعتمد.']
    when 'find:ar:Number portability' then array['تأخر مقدم الخدمة في تنفيذ طلب النقل عن المدة النظامية دون مسوغ مقبول.']
    when 'find:ar:Poor customer service' then array['ثبت إغلاق البلاغات دون معالجة وعدم الالتزام بمواعيد المتابعة المعلنة.']
    when 'find:ar:Slow internet speed' then array['أظهرت القياسات أن السرعة الفعلية أقل بكثير من الحد الأدنى المضمون في الباقة.']
    when 'find:ar:Service outage' then array['ثبت انقطاع الخدمة مدة تتجاوز الحد المسموح دون إشعار أو تعويض.']
    -- ------------------------------------------------ recommendation (upheld)
    when 'rec:ar:Billing dispute' then array['إلزام مقدم الخدمة بإلغاء الرسوم غير المستحقة وإعادة إصدار الفاتورة وإعادة المبالغ المحصلة.']
    when 'rec:ar:Unauthorized subscription' then array['إلزام مقدم الخدمة بإلغاء الاشتراك واسترداد جميع المبالغ المخصومة ومراجعة آلية التفعيل.']
    when 'rec:ar:Contracts & cancellation' then array['إلزام مقدم الخدمة بإلغاء الرسوم المفروضة وإنهاء العقد دون مقابل.']
    when 'rec:ar:Poor network coverage' then array['إلزام مقدم الخدمة بمعالجة التغطية في الموقع خلال 30 يوماً وتزويد الهيئة بتقرير القياس.']
    when 'rec:ar:Number portability' then array['إلزام مقدم الخدمة بإتمام النقل فوراً وتعويض المستفيد عن مدة الانقطاع.']
    when 'rec:ar:Poor customer service' then array['إلزام مقدم الخدمة بمعالجة البلاغ وتقديم اعتذار رسمي ومراجعة إجراءات إغلاق البلاغات.']
    when 'rec:ar:Slow internet speed' then array['إلزام مقدم الخدمة بتحسين السرعة إلى الحد المضمون أو تخفيض قيمة الاشتراك بما يتناسب.']
    when 'rec:ar:Service outage' then array['إلزام مقدم الخدمة بإعادة الخدمة وتعويض المستفيد عن مدة الانقطاع وفق الضوابط.']
  end;
  if arr is null then return null; end if;
  return arr[1 + (p_n % array_length(arr, 1))];
end $$;

-- Study / decision wording for a given outcome
create or replace function pg_temp.demo_study(p_cat text, p_outcome text, p_n integer)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'summary', (array['تمت دراسة الشكوى ومراجعة رد مقدم الخدمة والمستندات المرفقة.',
                      'راجع الباحث سجل الخدمة وكشف الحساب ورد مقدم الخدمة على طلب الإيضاح.',
                      'دُرست الشكوى بالاستعانة بالإدارة المختصة ومقارنتها بالشكاوى المماثلة.'])[1 + p_n % 3],
    'findings', case p_outcome
      when 'not_upheld' then 'أثبت مقدم الخدمة صحة الإجراء المتخذ بالمستندات، ولم يثبت وجود مخالفة لضوابط الهيئة.'
      when 'partially_upheld' then pg_temp.demo_text(p_cat, 'find', p_n) || ' إلا أن جزءاً من طلبات المستفيد لا يستند إلى أساس نظامي.'
      else pg_temp.demo_text(p_cat, 'find', p_n) end,
    'recommendation', case p_outcome
      when 'not_upheld' then 'حفظ الشكوى لعدم ثبوت المخالفة، مع توجيه المستفيد إلى الإجراءات المتاحة.'
      when 'partially_upheld' then pg_temp.demo_text(p_cat, 'rec', p_n) || ' مع رفض بقية الطلبات.'
      else pg_temp.demo_text(p_cat, 'rec', p_n) end,
    'decision', case p_outcome
      when 'not_upheld' then 'قررت اللجنة عدم قبول الشكوى لعدم ثبوت المخالفة.'
      when 'partially_upheld' then 'قررت اللجنة قبول الشكوى جزئياً: ' || pg_temp.demo_text(p_cat, 'rec', p_n)
      else 'قررت اللجنة قبول الشكوى: ' || pg_temp.demo_text(p_cat, 'rec', p_n) end)
$$;
-- END demo_text --------------------------------------------------------

do $seed$
declare
  -- teams
  t_bill uuid; t_mob uuid; t_fix uuid; t_tech uuid;
  -- departments
  d_legal uuid; d_lic uuid; d_spec uuid; d_qos uuid; d_num uuid;
  -- providers
  p_stc uuid; p_mobily uuid; p_zain uuid; p_salam uuid; p_virgin uuid; p_lebara uuid; p_go uuid; p_redbull uuid;
  -- categories
  c_bill uuid; c_unauth uuid; c_cov uuid; c_speed uuid; c_outage uuid;
  c_port uuid; c_contract uuid; c_cs uuid;
  -- users
  u_admin uuid; u_sup uuid; u_rbill uuid; u_rmob uuid; u_rfix uuid; u_rtech uuid;
  u_com uuid; u_legal uuid; u_qos uuid; u_pstc uuid; u_pmob uuid; u_ben uuid; u_vis uuid;
  u_ben2 uuid; u_ben3 uuid;
  -- loop
  i integer; v_cid uuid; v_dec uuid; v_sub timestamptz; v_prov uuid; v_cat uuid; v_team uuid; v_res uuid;
  v_who uuid; v_status public.complaint_status; v_closed timestamptz; v_sla integer; v_rating smallint;
  v_req uuid; v_act uuid;
  provs uuid[]; cats uuid[];
  v_lang text; v_cat_en text; v_out text; v_txt jsonb;
begin
  if exists (select 1 from public.teams) then
    raise notice 'Seed skipped: data already present';
    return;
  end if;
  perform setseed(0.42);

  -- ---------------- Work teams ----------------
  insert into public.teams (name_ar, name_en) values ('فريق الفوترة والعقود', 'Billing & Contracts Team')         returning id into t_bill;
  insert into public.teams (name_ar, name_en) values ('فريق خدمات الاتصالات المتنقلة', 'Mobile Services Team') returning id into t_mob;
  insert into public.teams (name_ar, name_en) values ('فريق الاتصالات الثابتة والإنترنت', 'Fixed & Internet Team') returning id into t_fix;
  insert into public.teams (name_ar, name_en) values ('فريق التقنية والفضاء', 'Technology & Space Team')           returning id into t_tech;

  -- ---------------- Internal departments ----------------
  insert into public.departments (name_ar, name_en) values ('الشؤون القانونية', 'Legal Affairs')           returning id into d_legal;
  insert into public.departments (name_ar, name_en) values ('إدارة الترخيص', 'Licensing')                  returning id into d_lic;
  insert into public.departments (name_ar, name_en) values ('إدارة الطيف الترددي', 'Spectrum Management') returning id into d_spec;
  insert into public.departments (name_ar, name_en) values ('إدارة قياس جودة الخدمة', 'Quality of Service') returning id into d_qos;
  insert into public.departments (name_ar, name_en) values ('إدارة الترقيم', 'Numbering')                  returning id into d_num;

  -- ---------------- Service providers (licensed telecom operators; reference data) ----------------
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('الاتصالات السعودية (stc)', 'stc', 'telecom', 'regulatory@stc.example')     returning id into p_stc;
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('موبايلي', 'Mobily', 'telecom', 'regulatory@mobily.example')                  returning id into p_mobily;
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('زين السعودية', 'Zain KSA', 'telecom', 'regulatory@zain.example')            returning id into p_zain;
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('سلام', 'Salam', 'telecom', 'regulatory@salam.example')                         returning id into p_salam;
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('فيرجن موبايل', 'Virgin Mobile', 'telecom', 'regulatory@virgin.example')     returning id into p_virgin;
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('ليبارا', 'Lebara', 'telecom', 'regulatory@lebara.example')                    returning id into p_lebara;
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('جو للاتصالات (GO)', 'GO Telecom', 'telecom', 'regulatory@go.example')         returning id into p_go;
  insert into public.service_providers (name_ar, name_en, sector, contact_email) values ('ريد بُل موبايل', 'Red Bull MOBILE', 'telecom', 'regulatory@redbull.example') returning id into p_redbull;

  -- ---------------- Complaint categories (SLA in calendar days, default team) ----------------
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('اعتراض على فاتورة', 'Billing dispute', 10, t_bill)                       returning id into c_bill;
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('اشتراك أو خدمة دون موافقة', 'Unauthorized subscription', 10, t_bill) returning id into c_unauth;
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('العقود وإلغاء الخدمة', 'Contracts & cancellation', 10, t_bill)          returning id into c_contract;
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('ضعف تغطية الشبكة', 'Poor network coverage', 20, t_mob)               returning id into c_cov;
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('نقل الرقم', 'Number portability', 5, t_mob)                           returning id into c_port;
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('سوء خدمة العملاء', 'Poor customer service', 10, t_mob)                returning id into c_cs;
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('بطء سرعة الإنترنت', 'Slow internet speed', 15, t_fix)                returning id into c_speed;
  insert into public.complaint_categories (name_ar, name_en, sla_days, default_team_id) values ('انقطاع الخدمة', 'Service outage', 7, t_fix)                           returning id into c_outage;

  -- ---------------- Users ----------------
  u_admin := pg_temp.mk_user('admin@demo.test', 'مدير النظام', 'admin');
  u_sup   := pg_temp.mk_user('supervisor@demo.test', 'نورة القحطاني', 'supervisor');
  u_rbill := pg_temp.mk_user('researcher.billing@demo.test', 'فهد العتيبي', 'researcher', t_bill);
  u_rmob  := pg_temp.mk_user('researcher.mobile@demo.test', 'سارة الدوسري', 'researcher', t_mob);
  u_rfix  := pg_temp.mk_user('researcher.fixed@demo.test', 'خالد الشهري', 'researcher', t_fix);
  u_rtech := pg_temp.mk_user('researcher.tech@demo.test', 'لمى الحربي', 'researcher', t_tech);
  u_com   := pg_temp.mk_user('committee@demo.test', 'د. عبدالله المالكي', 'committee');
  u_legal := pg_temp.mk_user('legal@demo.test', 'منيرة السبيعي', 'department', null, d_legal);
  u_qos   := pg_temp.mk_user('qos@demo.test', 'ماجد الغامدي', 'department', null, d_qos);
  u_pstc  := pg_temp.mk_user('provider.stc@demo.test', 'تركي البقمي', 'provider', null, null, p_stc);
  u_pmob  := pg_temp.mk_user('provider.mobily@demo.test', 'هند الجهني', 'provider', null, null, p_mobily);
  u_ben   := pg_temp.mk_user('beneficiary@demo.test', 'محمد العمري', 'beneficiary', null, null, null,
                             'citizen', 'national_id', '1012345678', '+966501234567', 'السعودية');
  u_vis   := pg_temp.mk_user('visitor@demo.test', 'John Carter', 'beneficiary', null, null, null,
                             'visitor', 'passport', 'P1234567', '+447700900123', 'United Kingdom');
  u_ben2  := pg_temp.mk_user('beneficiary2@demo.test', 'عبير السلمي', 'beneficiary', null, null, null,
                             'citizen', 'national_id', '1023456789', '+966502345678', 'السعودية');
  u_ben3  := pg_temp.mk_user('resident@demo.test', 'Omar Farooq', 'beneficiary', null, null, null,
                             'resident', 'iqama', '2111111111', '+966503456789', 'Pakistan');
  update public.profiles set identity_verified = true where id in (u_ben, u_ben2);

  -- ---------------- Simulated Nafath registry ----------------
  insert into public.sim_nafath_registry (national_id, id_type, full_name_ar, full_name_en, nationality, birth_date) values
    ('1012345678', 'national_id', 'محمد العمري',           'Mohammed Alomari',  'السعودية', '1990-04-12'),
    ('1098765432', 'national_id', 'أحمد بن علي الشمري',   'Ahmed Alshammari',  'السعودية', '1985-09-03'),
    ('1056781234', 'national_id', 'فاطمة سعد القرني',      'Fatimah Alqarni',   'السعودية', '1998-01-22'),
    ('2123456789', 'iqama',       'عمر فاروق',              'Omar Farooq Khan',  'باكستان',  '1988-06-30'),
    ('2198765432', 'iqama',       'ماريا سانتوس',           'Maria Santos',      'الفلبين',  '1993-11-15');

  -- ---------------- Historical complaints (for dashboard trends) ----------------
  provs := array[p_stc, p_stc, p_stc, p_mobily, p_mobily, p_zain, p_zain, p_salam, p_virgin, p_lebara, p_go, p_redbull];
  cats  := array[c_bill, c_cov, c_cov, c_speed, c_unauth, c_outage, c_contract, c_cs, c_port];

  for i in 1..46 loop
    v_prov := provs[1 + floor(random() * array_length(provs, 1))::int];
    v_cat  := cats[1 + floor(random() * array_length(cats, 1))::int];
    -- recurring problem pattern: stc coverage complaints in the last 90 days
    if i % 6 = 0 then v_prov := p_stc; v_cat := c_cov; end if;

    select default_team_id, sla_days into v_team, v_sla from public.complaint_categories where id = v_cat;
    v_res := case v_team when t_bill then u_rbill when t_mob then u_rmob when t_fix then u_rfix else u_rtech end;
    v_who := (array[u_ben, u_vis, u_ben2, u_ben3])[1 + floor(random() * 4)::int];
    v_sub := now() - make_interval(days => 12 + floor(random() * 165)::int, hours => floor(random() * 10)::int);

    if random() < 0.12 then
      v_status := 'rejected'; v_closed := v_sub + interval '2 days';
    else
      v_status := 'closed';
      v_closed := v_sub + make_interval(days => greatest(2, floor(v_sla * (0.4 + random() * 0.9))::int));
      if v_closed > now() - interval '1 day' then v_closed := now() - interval '1 day'; end if;
    end if;
    v_rating := case when random() < 0.7 then (2 + floor(random() * 4))::smallint end;
    v_lang   := case when v_who in (u_vis, u_ben3) then 'en' else 'ar' end;
    v_cat_en := (select name_en from public.complaint_categories where id = v_cat);
    v_out    := (array['upheld', 'upheld', 'partially_upheld', 'not_upheld'])[1 + floor(random() * 4)::int];
    v_txt    := pg_temp.demo_study(v_cat_en, v_out, i);

    insert into public.complaints (ref_no, complainant_id, provider_id, category_id, title, description,
      service_number, incident_date, contacted_provider, provider_ticket_no, status, priority, team_id, assigned_to,
      sla_due_at, submitted_at, closed_at, satisfaction_rating, created_at)
    values (
      'CMP-' || to_char(v_sub, 'YY') || '-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'),
      v_who, v_prov, v_cat,
      case when v_lang = 'en'
        then (select name_en from public.complaint_categories where id = v_cat) || ' — ' || (select name_en from public.service_providers where id = v_prov)
        else (select name_ar from public.complaint_categories where id = v_cat) || ' — ' || (select name_ar from public.service_providers where id = v_prov) end,
      pg_temp.demo_text(v_cat_en, 'desc', i, v_lang),
      '05' || lpad((floor(random() * 99999999))::text, 8, '0'), (v_sub - interval '5 days')::date, true,
      'TCK-' || (100000 + floor(random() * 899999))::int,
      v_status, 'normal', v_team, case when v_status = 'closed' then v_res end,
      v_sub + make_interval(days => v_sla), v_sub, v_closed,
      case when v_status = 'closed' then v_rating end, v_sub)
    returning id into v_cid;

    insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, to_status, visibility, created_at)
    values (v_cid, v_who, 'beneficiary', 'submitted', 'submitted', 'public', v_sub);

    if v_status = 'rejected' then
      insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, visibility, created_at)
      values (v_cid, u_sup, 'supervisor', 'rejected', 'submitted', 'rejected',
              'الشكوى خارج اختصاص الهيئة أو لم يسبقها تواصل فعلي مع مقدم الخدمة.', 'public', v_closed);
    else
      insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, visibility, created_at)
      values (v_cid, u_sup, 'supervisor', 'accepted', 'submitted', 'in_study', 'public', v_sub + interval '1 day');
      insert into public.recommendations (complaint_id, study_summary, findings, recommendation, proposed_outcome, submitted_by, created_at)
      values (v_cid, v_txt->>'summary', v_txt->>'findings', v_txt->>'recommendation', v_out::public.decision_outcome,
              v_res, v_closed - interval '1 day');
      insert into public.decisions (complaint_id, outcome, decision_text, decided_by, decided_at)
      values (v_cid, v_out::public.decision_outcome, v_txt->>'decision', u_com, v_closed)
      returning id into v_dec;
      insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, visibility, created_at)
      values (v_cid, u_com, 'committee', 'decision_issued', 'pending_committee', 'closed',
              v_txt->>'decision', 'public', v_closed);
    end if;
  end loop;

  -- ---------------- Showcase complaints (one per lifecycle stage) ----------------

  -- (1) Submitted, awaiting screening
  insert into public.complaints (ref_no, complainant_id, provider_id, category_id, title, description, service_number,
    incident_date, contacted_provider, provider_ticket_no, provider_response, expected_resolution, team_id, sla_due_at, submitted_at)
  values ('CMP-26-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'), u_ben, p_stc, c_bill,
    'فاتورة شهر نوفمبر مرتفعة بشكل غير مبرر',
    'صدرت فاتورة شهر نوفمبر بمبلغ 870 ريالاً بينما متوسط فواتيري 210 ريالاً. تضمنت الفاتورة رسوم تجوال دولي مع أنني لم أغادر المملكة خلال الفترة.',
    '0501234567', current_date - 20, true, 'STC-4471932', 'أفاد مقدم الخدمة بأن الرسوم صحيحة دون تقديم تفاصيل الاستخدام.',
    'إلغاء رسوم التجوال غير المستحقة وإعادة إصدار الفاتورة.', t_bill, now() + interval '9 days', now() - interval '1 day')
  returning id into v_cid;
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, to_status, visibility, created_at)
  values (v_cid, u_ben, 'beneficiary', 'submitted', 'submitted', 'public', now() - interval '1 day');

  -- (2) In study, waiting for the provider's answer
  insert into public.complaints (ref_no, complainant_id, provider_id, category_id, title, description, service_number,
    incident_date, contacted_provider, provider_ticket_no, expected_resolution, status, team_id, assigned_to, sla_due_at, submitted_at)
  values ('CMP-26-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'), u_ben2, p_mobily, c_unauth,
    'اشتراك في خدمة محتوى دون علمي',
    'لاحظت خصم 30 ريالاً أسبوعياً من رصيدي مقابل خدمة محتوى ترفيهي لم أشترك بها، وطلبت إلغاءها من مقدم الخدمة لكن الخصم مستمر.',
    '0559876543', current_date - 15, true, 'MBY-2290117', 'إلغاء الخدمة واسترداد المبالغ المخصومة.',
    'in_study', t_bill, u_rbill, now() + interval '4 days', now() - interval '6 days')
  returning id into v_cid;
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, visibility, created_at) values
    (v_cid, u_ben2, 'beneficiary', 'submitted', null, 'submitted', null, 'public', now() - interval '6 days'),
    (v_cid, u_sup, 'supervisor', 'accepted', 'submitted', 'in_study', null, 'public', now() - interval '5 days'),
    (v_cid, u_sup, 'supervisor', 'assigned', null, null, 'تم الإسناد آلياً لأقل الباحثين عبئاً في الفريق.', 'internal', now() - interval '5 days');
  insert into public.info_requests (complaint_id, target, target_provider_id, question, requested_by, due_at, created_at)
  values (v_cid, 'provider', p_mobily, 'نأمل تزويدنا بسجل الاشتراك في الخدمة (تاريخ ووسيلة الاشتراك وما يثبت موافقة العميل) وسجل المبالغ المخصومة.',
          u_rbill, now() + interval '2 days', now() - interval '3 days')
  returning id into v_req;
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, note, visibility, meta, created_at)
  values (v_cid, u_rbill, 'researcher', 'info_requested', 'نأمل تزويدنا بسجل الاشتراك في الخدمة.', 'internal',
          jsonb_build_object('target', 'provider', 'request_id', v_req), now() - interval '3 days');

  -- (3) Pending committee decision
  insert into public.complaints (ref_no, complainant_id, provider_id, category_id, title, description, service_number,
    incident_date, contacted_provider, provider_ticket_no, status, team_id, assigned_to, sla_due_at, submitted_at)
  values ('CMP-26-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'), u_vis, p_stc, c_contract,
    'Early termination fee charged after cancellation',
    'I cancelled my prepaid line before leaving the Kingdom. The provider charged a 400 SAR early termination fee although the contract had no minimum term.',
    '0567778888', current_date - 25, true, 'STC-4419920', 'pending_committee', t_bill, u_rbill, now() + interval '1 day', now() - interval '9 days')
  returning id into v_cid;
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, visibility, created_at) values
    (v_cid, u_vis, 'beneficiary', 'submitted', null, 'submitted', null, 'public', now() - interval '9 days'),
    (v_cid, u_sup, 'supervisor', 'accepted', 'submitted', 'in_study', null, 'public', now() - interval '8 days'),
    (v_cid, u_rbill, 'researcher', 'recommendation_submitted', 'in_study', 'pending_committee', null, 'internal', now() - interval '1 day'),
    (v_cid, u_rbill, 'researcher', 'under_committee_review', null, null, null, 'public', now() - interval '1 day');
  insert into public.recommendations (complaint_id, study_summary, findings, recommendation, proposed_outcome, proposed_actions, submitted_by, created_at)
  values (v_cid,
    'راجع الفريق عقد الخدمة المسبقة الدفع ورد مقدم الخدمة على طلب الإيضاح.',
    'العقد لا يتضمن حداً أدنى للمدة، ورسوم الإنهاء المبكر لا تنطبق على الخدمات المسبقة الدفع.',
    'إلزام مقدم الخدمة بإلغاء رسوم الإنهاء المبكر وإعادة المبلغ للمستفيد خلال 10 أيام.',
    'upheld', '[{"assignee_type":"provider","description":"إعادة مبلغ 400 ريال للمستفيد"}]'::jsonb, u_rbill, now() - interval '1 day');

  -- (4) Decision issued, action under follow-up by the provider
  insert into public.complaints (ref_no, complainant_id, provider_id, category_id, title, description, service_number,
    incident_date, contacted_provider, provider_ticket_no, status, team_id, assigned_to, sla_due_at, submitted_at)
  values ('CMP-26-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'), u_ben, p_stc, c_cov,
    'انعدام التغطية داخل المنزل في حي النرجس',
    'منذ شهرين لا تتوفر تغطية للجوال داخل المنزل في حي النرجس بالرياض، والمكالمات تنقطع باستمرار. أفاد مقدم الخدمة بأن الشبكة سليمة.',
    '0501234567', current_date - 60, true, 'STC-4300125', 'in_execution', t_mob, u_rmob, now() + interval '3 days', now() - interval '17 days')
  returning id into v_cid;
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, visibility, created_at) values
    (v_cid, u_ben, 'beneficiary', 'submitted', null, 'submitted', null, 'public', now() - interval '17 days'),
    (v_cid, u_sup, 'supervisor', 'accepted', 'submitted', 'in_study', null, 'public', now() - interval '16 days'),
    (v_cid, u_rmob, 'researcher', 'info_responded', null, null, 'أظهرت قياسات الفريق الميداني ضعف الإشارة (-115 dBm) داخل المباني في الحي.', 'internal', now() - interval '9 days'),
    (v_cid, u_com, 'committee', 'decision_issued', 'pending_committee', 'in_execution',
     'ثبت ضعف التغطية في الموقع، وتلزم اللجنة مقدم الخدمة بمعالجة التغطية وإفادة الهيئة.', 'public', now() - interval '3 days');
  insert into public.info_requests (complaint_id, target, target_department_id, question, response, status, requested_by, responded_by, due_at, created_at, responded_at)
  values (v_cid, 'department', d_qos, 'نأمل إجراء قياس ميداني لمستوى التغطية في حي النرجس.',
          'أظهرت قياسات الفريق الميداني ضعف الإشارة (-115 dBm) داخل المباني في الحي.', 'answered', u_rmob, u_qos,
          now() - interval '8 days', now() - interval '14 days', now() - interval '9 days');
  insert into public.recommendations (complaint_id, study_summary, findings, recommendation, proposed_outcome, submitted_by, created_at)
  values (v_cid, 'دراسة الشكوى بالاستعانة بقياسات إدارة جودة الخدمة.', 'ضعف تغطية مثبت بالقياس الميداني.',
          'إلزام مقدم الخدمة بمعالجة التغطية خلال 30 يوماً.', 'upheld', u_rmob, now() - interval '5 days');
  insert into public.decisions (complaint_id, outcome, decision_text, decided_by, decided_at)
  values (v_cid, 'upheld', 'ثبت ضعف التغطية في الموقع، وتلزم اللجنة مقدم الخدمة بمعالجة التغطية وإفادة الهيئة.', u_com, now() - interval '3 days')
  returning id into v_dec;
  insert into public.decision_actions (complaint_id, decision_id, assignee_type, provider_id, description, due_date)
  values (v_cid, v_dec, 'provider', p_stc, 'معالجة ضعف التغطية في حي النرجس وتزويد الهيئة بتقرير القياس بعد المعالجة', current_date + 27)
  returning id into v_act;
  insert into public.decision_actions (complaint_id, decision_id, assignee_type, department_id, description, due_date)
  values (v_cid, v_dec, 'department', d_qos, 'إعادة القياس الميداني للتحقق من المعالجة', current_date + 30);

  -- (5) Returned to the complainant for missing information
  insert into public.complaints (ref_no, complainant_id, provider_id, category_id, title, description, service_number,
    incident_date, contacted_provider, provider_ticket_no, status, team_id, sla_due_at, submitted_at)
  values ('CMP-26-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'), u_vis, p_zain, c_outage,
    'Fiber internet down for a week',
    'My home fiber connection has been down for seven days. The provider keeps saying a technician will visit but nobody came.',
    null, current_date - 8, true, 'ZN-88123', 'returned', t_fix, now() + interval '5 days', now() - interval '2 days')
  returning id into v_cid;
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, visibility, created_at) values
    (v_cid, u_vis, 'beneficiary', 'submitted', null, 'submitted', null, 'public', now() - interval '2 days'),
    (v_cid, u_sup, 'supervisor', 'returned', 'submitted', 'returned',
     'Please add the service (account) number of the fiber line and the installation address so we can follow up with the provider.', 'public', now() - interval '1 day');

  -- (6) Overdue complaint (SLA breached) still in study
  insert into public.complaints (ref_no, complainant_id, provider_id, category_id, title, description, service_number,
    incident_date, contacted_provider, provider_ticket_no, status, priority, team_id, assigned_to, sla_due_at, submitted_at)
  values ('CMP-26-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'), u_ben3, p_salam, c_speed,
    'Internet speed far below the subscribed package',
    'I subscribed to a 200 Mbps package but speed tests over three weeks never exceed 25 Mbps. The provider closed my ticket without a fix.',
    '0114567890', current_date - 30, true, 'SLM-55120', 'in_study', 'high', t_fix, u_rfix, now() - interval '2 days', now() - interval '17 days')
  returning id into v_cid;
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, visibility, created_at) values
    (v_cid, u_ben3, 'beneficiary', 'submitted', null, 'submitted', 'public', now() - interval '17 days'),
    (v_cid, u_sup, 'supervisor', 'accepted', 'submitted', 'in_study', 'public', now() - interval '16 days');

  -- Welcome notifications so each demo account has something in its bell
  insert into public.notifications (user_id, type, meta)
  select id, 'welcome', '{}'::jsonb from public.profiles;

  raise notice 'Seed completed';
end
$seed$;
