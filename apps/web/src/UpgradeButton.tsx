import type { UpgradeClickedPlacement } from '@tasklight/analytics-web';
import { useAnalytics } from './analytics';
import { api, type User } from './api';

export function UpgradeButton(props: {
  placement: UpgradeClickedPlacement;
  onUpgraded: (user: User) => void;
}) {
  const analytics = useAnalytics();

  async function upgrade() {
    // Only the click. The API sends Plan Upgraded once the upgrade has happened.
    analytics.send((events) => events.upgradeClicked({ placement: props.placement }));
    props.onUpgraded(await api.upgrade());
  }

  return <button onClick={() => void upgrade()}>Upgrade to Pro</button>;
}
