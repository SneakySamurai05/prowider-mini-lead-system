import './globals.css';
import Link from 'next/link';
export const metadata={title:'Prowider Mini Lead System',description:'Lead distribution evaluation demo'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body><header><Link href="/" className="logo">Prowider<span> / demo</span></Link><nav><Link href="/request-service">Customer enquiry</Link><Link href="/dashboard">Providers</Link><Link href="/test-tools">Test tools</Link></nav></header><main>{children}</main><footer>Evaluation demo • Use synthetic data only.</footer></body></html>}
