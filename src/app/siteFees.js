// What the site takes on spot trades. Kept apart from the pages' code, so the server's trade robot reads the same figures.
export const SITE_FEE_BPS = 0; // spot is free (0% brokerage) at the owner's request; the fee code stays for a later change
export const REF_SHARE_BPS = 0; // spot is free (0% site fee), so there is nothing to share; 10 (0.10%) when the 0.25% fee is on
