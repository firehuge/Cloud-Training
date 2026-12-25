// Drives the Oracle Cloud side of the page in headless Chrome like a trainee, and fails on any console or page error.
// BASE=http://127.0.0.1:8099 node test/ui-oci.mjs
import { BASE, cert, check, cloud, finish, fits, name, node, page, run, shot, tf, view } from './ui-kit.mjs';

try {
  await page.goto(BASE); await page.fill('dialog input', name); await page.click('dialog button.primary'); await page.waitForSelector('.lab'); await page.waitForTimeout(900);
  const offered = await page.locator('#clouds button:visible').allTextContents();
  check('the switcher shows Oracle Cloud', offered.includes('OCI'), offered.join());
  await cloud('oci');
  check('twelve labs and the OCI Sandbox', (await page.locator('.lab').count()) === 13 && /OCI Sandbox/.test(await page.locator('.lab').last().textContent()), await page.locator('.lab').allTextContents());
  check('engine is up', /floci-oci 0\.9\.1/.test(await page.locator('#engineName').textContent()), await page.locator('#engineName').textContent());
  check('the tenancy is shown', /cloudsim[0-9a-f]{16}/.test(await page.locator('#wsButton').textContent()), await page.locator('#wsButton').textContent());
  await fits('start'); await shot('oci-empty');
  await page.locator('[data-lab=oci-lab1]').click(); await page.waitForTimeout(500);
  await tf('init'); await tf('apply -auto-approve');
  await page.waitForTimeout(800);
  check('VCN on the canvas', await node('vcn-lab1').count(), await page.locator('#canvas').textContent());
  await run('oci network vcn list --compartment-id ' + ((await page.locator('#wsButton').textContent()).match(/ocid1\.tenancy\.oc1\.\.cloudsim[0-9a-f]{16}/) || [''])[0]);
  await shot('oci-lab1');
  await view('cert'); await cert.locator('[data-track=oci]').click();
  const exams = (await cert.locator('[data-exam]').allTextContents()).join();
  check('OCI exams are offered', /OCI Foundations/.test(exams) && /Architect Associate/.test(exams), exams);
  await cert.locator('[data-exam=ocif]').click();
  check('foundations has 24 questions', /of 24/.test(await cert.locator('.qhead').first().textContent()), await cert.locator('.qhead').first().textContent());
  await cert.locator('[data-exam=ocia]').click();
  check('architect has 24 questions', /of 24/.test(await cert.locator('.qhead').first().textContent()), await cert.locator('.qhead').first().textContent());
  await cert.locator('[data-tab=notes]').click();
  check('Oracle study notes mention three addresses', /three addresses/.test(await cert.textContent()));
  await fits('notes'); await shot('oci-notes');
} catch (e) { check('ui ran to the end', false, e.stack); }
await finish();
