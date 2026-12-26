import Atlas from './atlas'
import {today} from '@/lib/radar'
export const dynamic='force-dynamic'
export default function Page(){return <Atlas date={today()}/>}
