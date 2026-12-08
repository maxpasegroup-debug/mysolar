export const rules =
  'Only a new customer account created with a valid code can be referred. One referral is allowed per new customer account; self-referrals and duplicate accounts or installation claims are blocked or rejected. A reward is considered only after the referred customer has a completed installation, a completed handover milestone, a handover evidence reference and a file explicitly shared for platform review. A platform reviewer checks the evidence and fraud indicators before approving the configured reward. A cancelled installation does not qualify. Disputes pause unpaid rewards. Payout is made outside MY SOLAR and recorded with an external reference; MY SOLAR does not transfer or verify the money.';
export const settings = async (db) =>
  (
    await db.query(
      'SELECT enabled,reward_amount_paise,payout_method,rules_version,updated_at FROM referral_program_control WHERE id=true'
    )
  ).rows[0];
