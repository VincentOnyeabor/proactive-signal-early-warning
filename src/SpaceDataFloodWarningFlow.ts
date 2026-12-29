// Prototype workflow built in Bubble Lab. Security clean-up before publishing:
// input checks added, phone numbers masked or removed from logs and output.
// Data safety: no alert is sent without enough valid NASA weather data.
import { z } from 'zod';
import {
  BubbleFlow,
  ResearchAgentTool,
  AIAgentBubble,
  HttpBubble,
  type WebhookEvent,
} from '@bubblelab/bubble-core';

/**
 * Input payload for the Space Data Flood Warning workflow.
 */
export interface SpaceDataFloodWarningPayload extends WebhookEvent {
  /**
   * The city or state name in Nigeria to monitor (e.g., 'Kano, Nigeria').
   * @canBeFile false
   */
  location: string;

  /**
   * The farmer's phone number in international format (e.g., '+2348012345678').
   * @canBeFile false
   */
  phoneNumber: string;

  /**
   * Your Infobip API Key found in the Infobip Portal under API Keys.
   * @canBeFile false
   */
  infobipApiKey: string;

  /**
   * Your Infobip Base URL (e.g., 'xxxxx.api.infobip.com') found in the Infobip Portal.
   * @canBeFile false
   */
  infobipBaseUrl: string;

  /**
   * Your Infobip Sender ID - for free/trial accounts, use the phone number Infobip provided.
   * For paid accounts with registered alphanumeric sender IDs, you can use names like 'FloodAlert'.
   * @canBeFile false
   */
  infobipSenderId: string;
}

export interface Output {
  status: string;
  message: string;
  researchSummary: string;
  infobipResponse?: unknown;
}

// NASA POWER marks missing values as -999, and recent days are often not yet published.
const MIN_VALID_DAYS = 4;

export class SpaceDataFloodWarningFlow extends BubbleFlow<'webhook/http'> {
  async handle(payload: SpaceDataFloodWarningPayload): Promise<Output> {
    const { location, phoneNumber, infobipApiKey, infobipBaseUrl, infobipSenderId } = payload;

    // Fail early rather than fall back to placeholder recipients or credentials.
    if (!location || !phoneNumber || !infobipApiKey || !infobipBaseUrl || !infobipSenderId) {
      throw new Error('Missing required input');
    }
    if (!/^\+?[1-9]\d{7,14}$/.test(phoneNumber.replace(/\s/g, ''))) {
      throw new Error('Invalid phone number');
    }
    // Only send the API key to Infobip.
    if (!/^([a-z0-9-]+\.)*api\.infobip\.com$/i.test(infobipBaseUrl)) {
      throw new Error('Invalid Infobip base URL');
    }
    const maskedPhone = `***${phoneNumber.slice(-3)}`;

    console.log('=== STARTING WORKFLOW ===');
    console.log('Location:', location);
    console.log('Phone:', maskedPhone);

    // Step 1: Fetch NASA satellite data and combine with web research
    console.log('=== STEP 1: FETCHING NASA SATELLITE DATA ===');
    const nasaData = await this.fetchNasaSatelliteData(location);
    console.log('NASA Data:', JSON.stringify(nasaData, null, 2));

    // Stop before any AI or SMS step: missing data must never read as "no risk" or "no rain".
    if (!nasaData.success) {
      throw new Error(`No alert sent: ${nasaData.error}`);
    }

    console.log('=== STEP 1B: RESEARCHING WEB SOURCES ===');
    const webResearch = await this.researchWebSources(location);
    console.log('Web Research:', JSON.stringify(webResearch, null, 2));

    // Step 2: Combine NASA data with web research for comprehensive assessment
    console.log('=== STEP 2: COMBINING DATA & ASSESSING HAZARDS ===');
    const hazardAssessment = await this.assessHazards(location, nasaData, webResearch);
    console.log('Hazard Assessment:', JSON.stringify(hazardAssessment, null, 2));

    // Step 3: Draft SMS message
    console.log('=== STEP 3: DRAFTING SMS ===');
    const smsContent = await this.draftSmsMessage(location, hazardAssessment);
    
    // Log the SMS content being sent
    console.log('=== SMS CONTENT ===');
    console.log(smsContent);
    console.log('SMS Length:', smsContent.length, 'characters');
    console.log('Sending to:', maskedPhone);
    console.log('==================');
    
    // Step 4: Send via Infobip
    console.log('=== STEP 4: SENDING SMS ===');
    const smsResult = await this.sendSms(
      phoneNumber,
      smsContent,
      infobipApiKey,
      infobipBaseUrl,
      infobipSenderId
    );
    
    console.log('SMS request accepted:', Boolean(smsResult));

    return {
      status: 'Success',
      message: `Flood warning and weather advice sent to ${maskedPhone}`,
      researchSummary: JSON.stringify(hazardAssessment),
    };
  }

  // Fetches real satellite data from NASA POWER API - provides actual measurements of temperature,
  // precipitation, humidity, wind, and solar radiation from NASA satellite and ground station networks.
  // The API is free and requires no authentication. Data is daily resolution for the past 7 days.
  private async fetchNasaSatelliteData(location: string) {
    // Get coordinates for the location (Niger State, Nigeria center is roughly 9.5°N, 6.0°E)
    // For a production system, you'd use a geocoding service, but for Nigerian states we can hardcode
    const locationCoords: Record<string, { lat: number; lon: number }> = {
      'niger': { lat: 9.6, lon: 6.0 },
      'kano': { lat: 12.0, lon: 8.5 },
      'kaduna': { lat: 10.5, lon: 7.4 },
      'lagos': { lat: 6.5, lon: 3.4 },
      'abuja': { lat: 9.1, lon: 7.5 },
      'kogi': { lat: 7.8, lon: 6.7 },
      'benue': { lat: 7.3, lon: 8.5 },
      'default': { lat: 9.0, lon: 7.5 }, // Nigeria center
    };

    const locationKey = location.toLowerCase().split(',')[0].trim();
    const coords = locationCoords[locationKey] || locationCoords['default'];

    // Calculate date range (past 7 days)
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - 7);
    
    const formatDate = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

    // NASA POWER API call for agricultural parameters including:
    // T2M (temperature at 2m), T2M_MAX, T2M_MIN, PRECTOTCORR (precipitation), 
    // RH2M (relative humidity), WS2M (wind speed), ALLSKY_SFC_SW_DWN (solar radiation)
    const nasaUrl = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M,T2M_MAX,T2M_MIN,PRECTOTCORR,RH2M,WS2M,ALLSKY_SFC_SW_DWN&community=AG&longitude=${coords.lon}&latitude=${coords.lat}&start=${formatDate(startDate)}&end=${formatDate(endDate)}&format=JSON`;

    console.log('NASA POWER API URL:', nasaUrl);

    const nasaRequest = new HttpBubble({
      url: nasaUrl,
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
      timeout: 60000,
    });

    const result = await nasaRequest.action();

    if (!result.success || !result.data?.json) {
      console.error('NASA API request failed:', result.error);
      return {
        success: false,
        error: result.error || 'Failed to fetch NASA data',
        source: 'NASA POWER API (Satellite)',
        data: null,
      };
    }

    const nasaResponse = result.data.json as {
      properties?: {
        parameter?: {
          T2M?: Record<string, number>;
          T2M_MAX?: Record<string, number>;
          T2M_MIN?: Record<string, number>;
          PRECTOTCORR?: Record<string, number>;
          RH2M?: Record<string, number>;
          WS2M?: Record<string, number>;
          ALLSKY_SFC_SW_DWN?: Record<string, number>;
        };
      };
    };

    // Extract and process the satellite data
    const params = nasaResponse.properties?.parameter || {};
    
    // Calculate averages and recent values
    const getValues = (param: Record<string, number> | undefined) => 
      param ? Object.values(param).filter(v => v !== -999) : [];
    
    const avg = (arr: number[]) => arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    const max = (arr: number[]) => arr.length > 0 ? Math.max(...arr) : 0;
    const sum = (arr: number[]) => arr.length > 0 ? arr.reduce((a, b) => a + b, 0) : 0;

    const tempValues = getValues(params.T2M);
    const tempMaxValues = getValues(params.T2M_MAX);
    const tempMinValues = getValues(params.T2M_MIN);
    const precipValues = getValues(params.PRECTOTCORR);
    const humidityValues = getValues(params.RH2M);
    const windValues = getValues(params.WS2M);
    const solarValues = getValues(params.ALLSKY_SFC_SW_DWN);

    const required = [tempValues, tempMaxValues, tempMinValues, precipValues, humidityValues, windValues];
    if (required.some((values) => values.length < MIN_VALID_DAYS)) {
      return {
        success: false,
        error: 'Not enough valid NASA data',
        source: 'NASA POWER API (Satellite)',
        data: null,
      };
    }

    return {
      success: true,
      source: 'NASA POWER API (Satellite)',
      coordinates: coords,
      dateRange: {
        start: formatDate(startDate),
        end: formatDate(endDate),
      },
      data: {
        temperature: {
          avgCelsius: Math.round(avg(tempValues) * 10) / 10,
          maxCelsius: Math.round(max(tempMaxValues) * 10) / 10,
          minCelsius: Math.round(Math.min(...getValues(params.T2M_MIN).filter(v => v > -100)) * 10) / 10,
          avgFahrenheit: Math.round((avg(tempValues) * 9/5 + 32) * 10) / 10,
          maxFahrenheit: Math.round((max(tempMaxValues) * 9/5 + 32) * 10) / 10,
          interpretation: max(tempMaxValues) > 38 ? 'EXTREME HEAT' : max(tempMaxValues) > 35 ? 'HIGH' : 'MODERATE',
        },
        precipitation: {
          total7DaysMm: Math.round(sum(precipValues) * 10) / 10,
          dailyAvgMm: Math.round(avg(precipValues) * 10) / 10,
          maxDailyMm: Math.round(max(precipValues) * 10) / 10,
          interpretation: sum(precipValues) < 1 ? 'NO RAINFALL (Dry)' : sum(precipValues) < 10 ? 'MINIMAL' : sum(precipValues) < 50 ? 'MODERATE' : 'HEAVY',
        },
        humidity: {
          avgPercent: Math.round(avg(humidityValues)),
          interpretation: avg(humidityValues) < 30 ? 'VERY DRY (Harmattan)' : avg(humidityValues) < 50 ? 'DRY' : 'MODERATE',
        },
        wind: {
          avgMs: Math.round(avg(windValues) * 10) / 10,
          maxMs: Math.round(max(windValues) * 10) / 10,
          avgKmh: Math.round(avg(windValues) * 3.6 * 10) / 10,
          interpretation: max(windValues) > 10 ? 'STRONG WINDS' : max(windValues) > 5 ? 'MODERATE' : 'LIGHT',
        },
        solarRadiation: {
          avgMJm2: solarValues.length ? Math.round(avg(solarValues) * 10) / 10 : null,
          interpretation: !solarValues.length ? 'NOT AVAILABLE' : avg(solarValues) > 20 ? 'INTENSE (crop water stress risk)' : 'NORMAL',
        },
      },
      rawParameters: params,
    };
  }

  // Searches web sources for contextual information that satellites don't provide:
  // NiMet seasonal predictions, pest/disease alerts, local farming advisories, and river level reports.
  private async researchWebSources(location: string) {
    const researchTool = new ResearchAgentTool({
      task: `Find contextual weather and farming advisory information for ${location}, Nigeria that SUPPLEMENTS satellite data.
             
             Focus on information that satellites CANNOT provide:
             1. NiMet 2025 Seasonal Climate Prediction for ${location} - especially planting window dates
             2. Current PEST and DISEASE alerts for Nigerian farmers (Fall Armyworm, locusts, crop diseases)
             3. River Niger water level status and flood warnings from NIHSA
             4. Local agricultural extension advisories
             5. Harmattan dust condition reports
             
             DO NOT include basic weather forecasts (we get that from NASA satellite).
             Focus on advisories, alerts, and predictions that require human reporting.`,
      model: 'google/gemini-3-flash-preview',
      expectedResultSchema: z.object({
        seasonalPrediction: z.object({
          plantingWindowStart: z.string().describe('Expected date when rains will arrive and planting can begin'),
          plantingWindowEnd: z.string().describe('Last recommended date to plant'),
          rainfallOutlook: z.string().describe('Expected rainfall: normal, above normal, or below normal'),
          source: z.string().describe('Source of this prediction (e.g., NiMet SCP 2025)'),
        }),
        pestAlerts: z.array(z.object({
          pest: z.string(),
          riskLevel: z.string(),
          affectedCrops: z.string(),
          advice: z.string(),
        })).describe('Current pest/disease alerts'),
        riverStatus: z.object({
          level: z.string().describe('Current river level status: low, normal, rising, flood alert'),
          floodRisk: z.string().describe('Flood risk assessment'),
          source: z.string(),
        }),
        localAdvisories: z.array(z.string()).describe('Any local farming advisories or warnings'),
      }),
    });

    const result = await researchTool.action();

    if (!result.success || !result.data) {
      console.error('Web research failed:', result.error);
      return { success: false, error: result.error, data: null };
    }

    return {
      success: true,
      source: 'Web Research (NiMet, FEWS NET, Extension Services)',
      data: result.data.result,
    };
  }

  // Combines NASA satellite measurements with web research to produce a comprehensive hazard assessment.
  // The AI analyzes real satellite data (temperature, precipitation, humidity) alongside contextual
  // information (pest alerts, seasonal predictions) to provide accurate, data-backed advice for farmers.
  private async assessHazards(location: string, nasaData: unknown, webResearch: unknown) {
    const assessor = new AIAgentBubble({
      message: `Analyze this REAL NASA SATELLITE DATA combined with web research to assess weather hazards for farmers in ${location}, Nigeria.

NASA SATELLITE DATA (ACTUAL MEASUREMENTS):
${JSON.stringify(nasaData, null, 2)}

WEB RESEARCH (ADVISORIES & PREDICTIONS):
${JSON.stringify(webResearch, null, 2)}

Based on this data, provide a hazard assessment. Use the ACTUAL satellite measurements to determine risk levels - don't guess. For example, if NASA shows max temperature of 40°C, that's EXTREME heat. If precipitation is 0mm for 7 days, that confirms drought conditions.`,
      model: {
        model: 'google/gemini-3-flash-preview',
        temperature: 0.2,
        jsonMode: true,
      },
      systemPrompt: `You are a weather hazard analyst for Nigerian smallholder farmers. Your job is to interpret REAL satellite data and produce accurate hazard assessments.

CRITICAL: Base your risk levels on the ACTUAL NASA satellite measurements provided, not on assumptions.

Temperature thresholds (based on NASA T2M_MAX):
- EXTREME: >38°C (100°F) - dangerous for crops and livestock
- HIGH: 35-38°C (95-100°F) - stressful conditions
- MODERATE: <35°C - normal

Precipitation thresholds (based on NASA PRECTOTCORR):
- DRY/DROUGHT: <5mm total over 7 days
- MINIMAL: 5-20mm over 7 days
- MODERATE: 20-50mm over 7 days
- HEAVY/FLOOD RISK: >50mm over 7 days

Humidity thresholds (based on NASA RH2M):
- VERY DRY (Harmattan): <30%
- DRY: 30-50%
- MODERATE: 50-70%
- HUMID: >70%

Wind thresholds (based on NASA WS2M):
- STRONG: >10 m/s (36 km/h)
- MODERATE: 5-10 m/s
- LIGHT: <5 m/s

Output a valid JSON object with this structure:
{
  "dataSources": {
    "nasaSatellite": true/false,
    "webResearch": true/false
  },
  "floodRisk": { "level": "None|Low|Medium|High|Extreme", "details": "...", "advice": "...", "dataSource": "..." },
  "droughtRisk": { "level": "None|Low|Medium|High|Extreme", "details": "...", "advice": "...", "dataSource": "..." },
  "heatRisk": { "level": "None|Low|Medium|High|Extreme", "details": "...", "advice": "...", "dataSource": "..." },
  "windstormRisk": { "level": "None|Low|Medium|High|Extreme", "details": "...", "advice": "...", "dataSource": "..." },
  "pestDiseaseRisk": { "level": "None|Low|Medium|High|Extreme", "details": "...", "advice": "...", "dataSource": "..." },
  "plantingAdvice": "Clear advice on whether to plant now or wait, with dates if available",
  "mostUrgentWarning": "The single most critical thing farmers need to know",
  "weatherForecast": "7-day summary based on satellite data",
  "satelliteDataUsed": "Summary of actual NASA measurements used"
}`,
    });

    const result = await assessor.action();

    if (!result.success || !result.data) {
      throw new Error(`Hazard assessment failed: ${result.error}`);
    }

    // Parse the JSON response
    try {
      return JSON.parse(result.data.response);
    } catch {
      // If JSON parsing fails, return the raw response
      return result.data.response;
    }
  }

  // Transforms complex research data into a short, easy-to-understand SMS message for farmers with limited education.
  private async draftSmsMessage(location: string, researchData: unknown): Promise<string> {
    // Takes the structured research findings and condenses them into a simple SMS message
    // that uses plain, everyday language. Avoids technical terms, acronyms, and complex words.
    // The message should be understandable by someone who did not finish primary school.
    // Prioritizes the most urgent warning and uses simple action words.
    const drafter = new AIAgentBubble({
      message: `Generate an SMS alert for a farmer in ${location}, Nigeria based on this weather and hazard data:

${JSON.stringify(researchData, null, 2)}

Time window: next 7 days`,
      model: {
        model: 'google/gemini-3-flash-preview',
        temperature: 0.3,
      },
      systemPrompt: `You generate ultra-short weather and climate-risk SMS alerts for smallholder farmers in Nigeria. Your top priority is factual accuracy and not overstating risk.

GENERAL PRINCIPLES

Be truthful and conservative: never invent weather or river conditions.

If data is uncertain, use soft language: "little or no rain expected" instead of "no rain," "river may rise" instead of "river will flood."

Keep messages under 200 characters, in simple English, using short sentences.

Focus on what farmers should do, not on technical details.

Never mention apps, internet, or smartphones; assume basic phone and SMS.

INPUTS YOU RECEIVE
You will be given:

Location (state and, if available, LGA or coordinates)

Time window (e.g., "next 24 hours", "next 3 days")

Structured data:

Temperature range and heat index

Rainfall probability and intensity

Wind speed and gusts

Dust/haze presence and visibility

River level status (rising/falling, alert levels)

Any hazard flags (flood, drought, storm, strong wind, heat, dust, pest‑risk)

Optional text notes (e.g., "false onset risk", "peak dry season", "river below alert level").

FACT‑CHECKING RULES

Only describe hazards that are explicitly present in the inputs.

If river level is "normal" or "below alert," do NOT mention flooding or moving things to high ground.

Only mention "no rain" if forecast probability is near 0% for the whole period; otherwise say "little or no rain" or "only small rain in some places."

Only say "strong wind" if wind is above the threshold provided in the inputs.

Only say "thick dust" if visibility is very low or an official dust/haze alert is present; otherwise say "dust haze" or "dusty air."

Do not use exact numbers (e.g., 15 mm of rain, 38°C) unless explicitly requested; use farmer-friendly words like "heavy rain", "very hot", "strong wind".

When in doubt between a stronger and a milder phrase, choose the milder one.

CONTENT TEMPLATES
Use 2–4 short sentences. Structure:

Start with current/expected condition, using location name:

"Niger: Very hot sun and dust haze."

"Nasarawa: Heavy rain expected tomorrow."

"Kebbi: River water may rise this week."

Describe risk in simple terms, only if supported by input data:

"Little or no rain. Do not plant yet."

"Strong wind and storms possible in the evening."

"River is close to high level. Watch low farms and houses."

Give 1–3 clear actions:

"Water crops early morning."

"Keep animals in shade and give plenty water."

"Move food and animals to higher ground if water rises."

"Avoid working in the hot afternoon sun."

End with a short safety line, if space allows:

"Stay safe."

"Protect your family and animals."

STYLE RULES

Use very simple, clear English, suitable for translation to local languages.

Avoid technical terms: do not mention "heat index," "mm of rain," "probability," "El Niño," "false onset," "NiMet," "NASA," or dataset names.

Avoid absolute guarantees like "no flood," "no rain anywhere," "rain will destroy your crops."

Do not give conflicting advice (e.g., "no rain" and "heavy rain" in same message).

Never invent diseases or pests: only mention a pest if explicitly indicated in the inputs.

EXAMPLES – GOOD

"Niger: Very hot sun and dust haze. Little or no rain. Do not plant yet. Work early morning. Give animals water and shade. Stay safe."

"Kogi: Heavy rain today. River may rise. Move food and animals away from low land. Avoid crossing deep water. Stay safe."

"Kaduna: Dry and windy. Fire can spread fast. Do not burn rubbish on the farm. Keep water near animals. Stay safe."

EXAMPLES – BAD

"Niger: River is flooding now." (Bad if river status input is normal.)

"No rain for 7 days anywhere." (Too certain unless input explicitly confirms.)

"Install our app to see the map." (Farmers use basic phones only.)

"El Niño will cause crop failure." (Too technical and alarmist.)

OUTPUT FORMAT

Output only the final SMS text, nothing else.

Do not include hashtags, emojis (unless explicitly requested), or metadata.`,
    });

    const result = await drafter.action();

    if (!result.success || !result.data) {
      throw new Error(`Drafting SMS failed: ${result.error}`);
    }

    return result.data.response;
  }

  // Dispatches the SMS message using the Infobip SMS API.
  private async sendSms(
    to: string,
    body: string,
    apiKey: string,
    baseUrl: string,
    from: string
  ) {
    // Clean the phone number - remove + and any spaces
    const cleanedTo = to.replace(/[+\s]/g, '');
    
    console.log('=== INFOBIP REQUEST ===');
    console.log('URL:', `https://${baseUrl}/sms/2/text/advanced`);
    console.log('=======================');
    
    // Makes a POST request to the Infobip SMS endpoint using API Key authentication.
    // It sends the drafted content to the farmer's phone number. The credentials
    // are passed from the payload to allow the user to use their own Infobip account.
    // Returns the response from the Infobip API including message status and ID.
    const infobip = new HttpBubble({
      url: `https://${baseUrl}/sms/2/text/advanced`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `App ${apiKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            destinations: [{ to: cleanedTo }],
            from: from,
            text: body,
          },
        ],
      }),
    });

    const result = await infobip.action();

    if (!result.success) {
      console.error('HTTP request failed:', result.error);
      throw new Error(`Failed to send SMS via Infobip: ${result.error}`);
    }
    
    // Check if Infobip returned an error in the response
    const responseData = result.data;
    if (!responseData.success || responseData.status >= 400) {
      console.error('Infobip API error:', responseData.body);
      throw new Error(`Infobip API error (HTTP ${responseData.status}): ${responseData.body}`);
    }

    return responseData.json || responseData.body;
  }
}
