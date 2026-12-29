# ProActive Signal

**A prototype AI-powered early warning system to help smallholder farmers in Nigeria protect their crops and livelihoods, using satellite data, AI and simple SMS alerts.**

## The Problem

- Recent nationwide floods have caused billions of dollars in damage, with agriculture among the hardest-hit sectors.
- Nigeria has tens of millions of smallholder farmers, yet most lack timely, location-specific weather and climate information.
- Climate change is disrupting familiar seasons, making traditional planting and harvesting knowledge increasingly unreliable.
- Many farmers do not use smartphones, but most have basic or feature phones that can receive SMS.

## The Solution

A workflow that checks recent weather data and web sources for a location, then sends a clear, actionable SMS alert to a farmer. It currently runs on demand; continuous monitoring is the goal.

## Hazards Covered

| Hazard | Signals |
|---|---|
| 🌊 Flooding | Rainfall totals and river status from web research |
| ☀️ Drought | Rainfall deficits |
| 🔥 Extreme heat | High temperatures |
| 💨 Windstorms | Including Harmattan dust haze |
| 🐛 Pests | Weather-linked pest risks |

## How It Works

```mermaid
flowchart TD
    A(["Location and phone number received"]) --> B{"Inputs valid?"}
    B -- No --> X(["Stop: no SMS"])
    B -- Yes --> C["Fetch recent NASA POWER weather data"]
    C --> D{"Enough valid data?"}
    D -- No --> X
    D -- Yes --> E["AI researches advisories on the web"]
    E --> F["AI assesses hazards against thresholds"]
    F --> G["AI drafts a plain-language SMS"]
    G --> H["Send through Infobip"]
    H --> I(["Farmer receives SMS"])
```

If web research fails, the flow continues using the weather data.

| Stage | What happens |
|---|---|
| **Research** | The past 7 days of NASA POWER data is fetched, and an AI agent searches for NiMet, NIHSA, pest and local farming advisories |
| **Analysis** | An AI agent rates each hazard using thresholds written into its instructions |
| **Translation** | Complex findings become short messages in simple English, suitable for translation |
| **Delivery** | Practical advice arrives by SMS, with no internet, apps or smartphones required by the farmer |

![Bubble Lab workflow](images/workflow.png)

## In Action

Test alerts sent by the prototype:

<img src="images/sms.png" alt="SMS alerts received on a phone" width="320">

Infobip log confirming delivery to the handset (test messages to a UK number):

![Infobip delivery log](images/delivery-log.png)

Bubble Lab run history. The three runs shown each completed in about 64 to 74 seconds and cost about $0.20 to $0.27, as reported by Bubble Lab (SMS charges may be extra):

<img src="images/run-history.png" alt="Bubble Lab run history with duration and cost" width="480">

At that rate, a separate run for each of 1,000 farmers would cost about $200 to $270 per alert round.

## Key Decisions

| Decision | Chosen | Over | Why |
|---|---|---|---|
| **Channel** | SMS | Email, WhatsApp, Telegram | The conventional options were not practical for the target users, many of whom do not use smartphones |
| **Workflow platform** | Bubble Lab | n8n | Its AI assistant, Pearl, builds workflows from plain-English descriptions, which was the best building experience for this at the time |
| **AI model** | Google Gemini | Other models | Cost |
| **SMS provider** | Infobip | Other providers | Cost |

**What I learned:** generative AI output is non-deterministic. Two test alerts for Niger varied in the hazards reported and the advice given. Refining the prompts in Bubble Lab improved the messages, but prompting alone cannot guarantee consistency.

## Limitations and Risks

- **Accuracy:** prompt refinement is not proof of accuracy, which has not been formally measured. A wrong warning could cost a farmer a crop.
- **Consistency:** because AI output is non-deterministic, repeat runs may report hazards or advise actions differently.
- **Data lag:** NASA POWER weather data runs about 2–3 days behind, so it cannot provide early warning on its own.
- **Partial data:** an alert needs at least 4 days of valid weather values, so rainfall totals may not cover the full week. This minimum needs expert review.
- **Past, not forecast:** recent observations inform advice about the next 7 days.
- **Location coverage:** only seven locations have coordinates; others use a central Nigeria point.
- **Consent and privacy:** the workflow takes a phone number but has no consent or opt-out step.
- **Reach and funding:** this was a passion project and was not scaled. Enrolment, trust and running costs are unsolved. Running the full flow for every farmer would be costly, so a scaled version should assess each location once and send the result to all farmers there.

## What I Would Change Next

**Priority: let fixed rules decide whether to alert, and use AI only to word the message.** This targets the accuracy and consistency risks first: the same data would always produce the same decision, although AI wording could still vary and would need checking before sending. *This design is proposed, not built.*

**Current (prototype)**

```mermaid
flowchart TD
    A1["Data and web research"] --> A2["AI applies thresholds"]
    A2 --> A3["AI drafts SMS"]
    A3 --> A4["Send SMS"]
```

**Proposed (not built)**

```mermaid
flowchart TD
    B1["Forecast data"] --> B2["Threshold rules in code"]
    B2 --> B3["AI words approved advice"]
    B3 --> B4["Check consent and message"]
    B4 --> B5["Send SMS"]
    classDef changed fill:#dcebfd,stroke:#0b4f9c,color:#111111
    class B1,B2,B3,B4 changed
```

Blue boxes show what changes.

| Success measure | Proposed target |
|---|---|
| Same input data gives the same alert decision | 100% |
| Alerts using only approved advice | 100% |
| Alerts that fit in one SMS | 100% |
| Test farmers who can restate the action to take | At least 80% |

## Reaching Farmers

Getting alerts to the people who need them is the main open challenge. *These routes are proposed and have not been tested.*

| Route | How it helps |
|---|---|
| **Farmer cooperatives** | Enrol members through a sender they already trust |
| **Agricultural extension officers** | Check advice and explain it locally |
| **NGO or government sponsor** | Cover SMS costs so farmers do not pay |
| **Small pilot first** | Test one area and one hazard before scaling |

## Code

[View the workflow code](src/SpaceDataFloodWarningFlow.ts). Built in Bubble Lab, with input checks and phone-number masking and data safety checks added before publishing. It has been tested with simulated services, not re-run in Bubble Lab.

**Fixed after an AI-assisted code review:** missing NASA data could read as no rain, and a failed data request did not stop the alert. The workflow now sends nothing without enough valid data.

Run the tests with `npm install` and `npm test`.

## Technical Stack

| Layer | Technology |
|---|---|
| **Platform** | Bubble Lab (YC W26), workflow automation |
| **AI models** | Google Gemini, for research and SMS drafting |
| **Data sources** | NASA POWER API; Nigerian Meteorological Agency, Nigeria Hydrological Services Agency and local advisories via AI web research |
| **SMS** | Infobip API |

## Status

Prototype, not an operational warning service.
