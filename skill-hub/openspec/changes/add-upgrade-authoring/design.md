# Design

Preview resolves the authorized version and changelog. An opaque selection ID binds registry, target, Agent, installed baseline, exact proposed release and notes. Replan before applying selected rows. Only explicit selections authorize writes. Preserve legacy upgrade and install transaction behavior. No local data is sent to the Web UI.

Store immutable file manifests per prior draft revision. Reuse content-addressed objects scoped to each draft. Read the selected revision for comparison. Restore by copying verified bytes into a distinct unvalidated draft. Lock the current draft and require the latest successful validation for the same revision before exporting an immutable package. Normal publish preview, confirmation, scanning and review still apply. Release-note suggestions are deterministic and optional. No model or external workspace is needed.
