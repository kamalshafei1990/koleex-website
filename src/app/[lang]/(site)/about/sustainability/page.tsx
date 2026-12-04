import type {Metadata} from "next";
import {DynamicPage,pageMetadata} from "@/components/cms/DynamicPage";
type Props={params:Promise<{lang:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{return pageMetadata("about-sustainability",{},(await params).lang);}
export default async function Page({params}:Props){return <DynamicPage slug="about-sustainability" lang={(await params).lang}/>;}
