-- Read-only metadata; target SIDUO-STAGING only.
begin read only;
select to_regclass('siduo_member_internal.referral_issues') is not null as has_referral_issues,
       to_regclass('public.member_announcements') is not null as has_announcements,
       to_regprocedure('public.member_own_invitation_history(text)') is not null as has_invite_history,
       to_regclass('siduo_member_internal.referral_reward_intents') is not null as has_reward_schema,
       to_regprocedure('public.member_own_referral_rewards(text)') is not null as has_member_reward_read;
rollback;
