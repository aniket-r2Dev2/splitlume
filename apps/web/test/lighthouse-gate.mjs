import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const report=JSON.parse(await readFile(process.argv[2],"utf8"));
assert.ok(!report.runtimeError,JSON.stringify(report.runtimeError));
const performance=report.categories?.performance?.score;
const accessibility=report.categories?.accessibility?.score;
console.log(JSON.stringify({mode:process.argv[3],performance,accessibility,lcpMs:report.audits?.["largest-contentful-paint"]?.numericValue,cls:report.audits?.["cumulative-layout-shift"]?.numericValue,metrics:Object.fromEntries(["first-contentful-paint","speed-index","total-blocking-time","largest-contentful-paint","cumulative-layout-shift"].map(id=>[id,{value:report.audits?.[id]?.numericValue,score:report.audits?.[id]?.score}]))}));
assert.ok(Number.isFinite(performance)&&performance>=.9,"Lighthouse performance below 90");
assert.ok(Number.isFinite(accessibility)&&accessibility>=.95,"Lighthouse accessibility below 95");
