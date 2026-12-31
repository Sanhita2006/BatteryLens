import type { Route } from "../components/Shell";

export type AssistantPage = "estimator" | "validation" | "methodology" | "welcome" | "account" | "auth";

export const pageOf = (view: Route | "welcome"): AssistantPage =>
  view === "estimator" || view === "validation" || view === "methodology" || view === "welcome"
    ? view
    : view === "account"
      ? "account"
      : "auth";

export const PAGE_LABEL: Record<AssistantPage, string> = {
  estimator: "Battery Estimator",
  validation: "Model Validation",
  methodology: "Formula & Assumptions",
  welcome: "Welcome",
  account: "My Account",
  auth: "Sign in / Sign up",
};

export const SUGGESTIONS: Record<AssistantPage, string[]> = {
  estimator: [
    "What is Battery State of Health?",
    "How does the Battery Estimator work?",
    "What does the uncertainty range mean?",
    "How do I understand SHAP explanations?",
    "How can I generate a PDF report?",
    "What does my battery health result mean?",
  ],
  validation: [
    "What does MAE mean in simple words?",
    "What is leave-one-battery-out validation?",
    "What does the conformal coverage chart show?",
    "Why compare against a Ridge baseline?",
    "Has this model been tested on real EVs?",
    "How do I read the test battery breakdown?",
  ],
  methodology: [
    "How is real-world range calculated?",
    "Which 5 inputs does the SoH model use?",
    "Why isn't battery capacity a model input?",
    "How were lab batteries mapped to EV inputs?",
    "What is the main limitation of the model?",
    "What happens when an input is unknown?",
  ],
  welcome: ["What is BatteryLens?", "What is Battery State of Health?", "Is this a certified battery inspection?"],
  account: [
    "Do I need an account to use BatteryLens?",
    "What can I save in my account?",
    "How do I prefill the estimator from my garage?",
    "How do I download a saved PDF report?",
  ],
  auth: ["Do I need an account to use BatteryLens?", "What can I save in my account?", "Can I keep using BatteryLens as a guest?"],
};

export const WELCOME =
  "Hello! Welcome to BatteryLens. I'm your EV Battery Assistant. I can help you understand battery health, range predictions, model results and how to use this platform.";

/**
 * Built-in help shown ONLY when the AI service cannot answer. These are fixed, clearly labelled reference notes,
 * not generated answers.
 */
export const FALLBACK_TOPICS: Array<{ title: string; keys: RegExp; text: string }> = [
  { title: "State of Health (SoH)", keys: /\bsoh\b|state of health|health/i, text: "SoH is the battery's usable capacity as a percentage of when it was new. 80% means it holds roughly 80% as much energy as new." },
  { title: "Uncertainty range", keys: /uncertain|interval|band|confidence|conformal|coverage/i, text: "The band is the range in which the true SoH should fall most of the time. It widens when the seller has not told you some of the five inputs. Conformal calibration adjusts it using batteries the model never saw." },
  { title: "Range reality gap", keys: /range|gap|dashboard|claim|km/i, text: "The gap compares the dashboard's claimed range with a realistic range from usable energy (rated kWh x SoH) divided by consumption for your trip temperature, speed and AC use." },
  { title: "SHAP explanations", keys: /shap|explain|contribut|driver/i, text: "SHAP splits one estimate into per-input contributions. Bars pushing right raise the SoH estimate, bars pushing left lower it, compared with a baseline average." },
  { title: "PDF report", keys: /pdf|report|download|export/i, text: "Use the PDF report button in the header or in the Buyer report panel. It downloads a one-page summary of your inputs, SoH and range with their intervals, and a seller checklist." },
  { title: "Fast charging and charging habits", keys: /fast|dc|charg|habit|100/i, text: "Frequent DC fast charging and regularly charging to 100% are both associated with faster ageing. They are two of the five inputs the model uses." },
  { title: "Climate and driving conditions", keys: /climate|temp|cold|hot|weather|speed|ac\b|heating/i, text: "Home climate temperature is a SoH input. Trip temperature, average speed and AC/heating do not change SoH, but they change consumption and therefore range." },
  { title: "Vehicle presets", keys: /preset|vehicle|example|sample/i, text: "The three preset cards load ready-made inputs (a city EV, a hot fast-charger, a cold commuter). Click one, then adjust any field." },
  { title: "Model validation", keys: /valid|mae|rmse|lobo|baseline|test|accura/i, text: "Model Validation compares the XGBoost model with a simple baseline using batteries held out of training. MAE is the average SoH error in percentage points; lower is better." },
  { title: "Formula & assumptions", keys: /formula|assum|method|limit|lab|nasa/i, text: "Only SoH is machine-learned, from five buyer-visible inputs. Range comes from a fixed physics formula. The models were trained on laboratory cells, not real EVs." },
];

export function fallbackFor(question: string) {
  const hit = FALLBACK_TOPICS.filter((t) => t.keys.test(question));
  return hit.length ? hit.slice(0, 2) : [];
}
