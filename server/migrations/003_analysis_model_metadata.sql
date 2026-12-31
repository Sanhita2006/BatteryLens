-- Keep what the model actually produced alongside the inputs: SHAP contributions, model provenance, and whether the
-- narrative text came from Gemini or from the deterministic template.
ALTER TABLE analyses ADD COLUMN shap_json TEXT;
ALTER TABLE analyses ADD COLUMN shap_base_pct REAL;
ALTER TABLE analyses ADD COLUMN model_meta_json TEXT;
ALTER TABLE analyses ADD COLUMN narrative_source TEXT CHECK (narrative_source IN ('gemini','template'));
CREATE INDEX idx_analyses_vehicle ON analyses(vehicle_id);
