import shell from './shell';
import money from './money';
import security from './security';
import kyc from './kyc';
import support from './support';
import partners from './partners';

/** Every Persian translation of the client area, one file per group of pages. */
const fa: Readonly<Record<string, string>> = {
  ...shell,
  ...money,
  ...security,
  ...kyc,
  ...support,
  ...partners,
};

export default fa;
