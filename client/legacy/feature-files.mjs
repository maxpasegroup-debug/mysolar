// Source files for the classic entry points used by the existing workspace.
const groups = {
  account: 'account account-security login-dialog'.split(' '),
  workspace: 'app workspace automation operations private-download release-tools organization'.split(' '),
  business: 'boss-dashboard business-access business-onboarding commercial company-location growth onboarding'.split(' '),
  customer: 'customer-dashboard customer-dashboard-chrome customer-locale experience journey purchase'.split(' '),
  marketplace: 'marketplace solar-marketplace solar-discovery'.split(' '),
  public: 'landing public-header locale pwa welcome'.split(' '),
  sia: 'sia sia-company-setup sia-orb'.split(' '),
};
const files = new Map(Object.entries(groups).flatMap(([domain, names]) =>
  names.map(name => ['src/' + name + '.js', 'client/features/' + domain + '/' + name + '.js'])
));
files.set('src/india-geography.js', 'shared/india-geography.js');
export function clientFile(asset) {
  return files.get(asset) || 'client/public/' + asset;
}
