/**
 * UI-only guard for one pending password form submission. It is not
 * authentication or an authorization decision, and keeps no form contents.
 */
export function createPasswordSubmissionGuard() {
    let active: object | undefined;

    return {
        acquire(): (() => void) | undefined {
            if (active) {
                return undefined;
            }

            const attempt = {};
            active = attempt;
            return () => {
                if (active === attempt) {
                    active = undefined;
                }
            };
        }
    };
}
