import { ReportModel, type ReportDoc } from "@/models/Report";

export const reportRepository = {
  async create(data: Omit<ReportDoc, "_id" | "createdAt" | "updatedAt" | "status">): Promise<ReportDoc> {
    const doc = await ReportModel.create(data);
    return doc.toObject();
  },
};
