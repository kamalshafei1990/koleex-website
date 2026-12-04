import type {Metadata} from "next";
import {DynamicPage,pageMetadata} from "@/components/cms/DynamicPage";
type Props={params:Promise<{lang:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{return pageMetadata("solutions",{},(await params).lang);}
export default async function Page({params}:Props){return <DynamicPage slug="solutions" lang={(await params).lang}/>;}
