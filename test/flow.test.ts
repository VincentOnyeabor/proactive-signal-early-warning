import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { SpaceDataFloodWarningFlow } from '../src/SpaceDataFloodWarningFlow';
import { fake } from './bubble-core.stub';

const NAMES = ['T2M', 'T2M_MAX', 'T2M_MIN', 'PRECTOTCORR', 'RH2M', 'WS2M', 'ALLSKY_SFC_SW_DWN'];

// Builds a NASA-style response with `valid` real days followed by missing (-999) days.
const nasa = (valid: number) => ({
  properties: {
    parameter: Object.fromEntries(
      NAMES.map((name) => [
        name,
        Object.fromEntries(Array.from({ length: 8 }, (_, day) => [`day${day}`, day < valid ? 10 : -999])),
      ]),
    ),
  },
});

const run = () =>
  new (SpaceDataFloodWarningFlow as any)().handle({
    location: 'Niger',
    phoneNumber: '+2348012345678',
    infobipApiKey: 'test-key',
    infobipBaseUrl: 'test.api.infobip.com',
    infobipSenderId: 'TEST',
  });

beforeEach(() => Object.assign(fake, { nasa: nasa(5), nasaOk: true, smsSent: 0, aiCalls: 0 }));

test('sends one alert when there is enough data', async () => {
  await run();
  assert.equal(fake.smsSent, 1);
});

for (const [name, setup] of [
  ['every value is missing', () => (fake.nasa = nasa(0))],
  ['too few days are valid', () => (fake.nasa = nasa(3))],
  ['the NASA request fails', () => (fake.nasaOk = false)],
] as const) {
  test(`sends nothing when ${name}`, async () => {
    setup();
    await assert.rejects(run, /No alert sent/);
    assert.equal(fake.smsSent, 0);
    assert.equal(fake.aiCalls, 0);
  });
}
