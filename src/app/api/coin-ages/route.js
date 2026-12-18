// Launch dates of exchange coins for the coin table's Age column (logic in ../coinAges.js)
import { coinAgesGET, coinAgesPOST } from "../coinAges";

export const dynamic = "force-dynamic";
export const GET = coinAgesGET;
export const POST = coinAgesPOST;
